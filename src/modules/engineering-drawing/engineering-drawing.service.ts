import {
  Injectable,
  ConflictException,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';

import {
  syncPlanFiles,
  scanPlanFiles,
  snapshotPlanFiles,
  missingForExecution,
} from './plan-files.utility';

import type {
  SubmitDrawingDto,
  DrawingDecisionDto,
} from './engineering-drawing.dto';

import {
  blankPlanData,
  DRAWING_CHECKLIST,
  type DrawingEvent,
  type DrawingStatus,
  DRAWING_TRANSITIONS,
  type EngineeringDrawing,
  DRAWING_STATUS_LOG_LABELS,
  APPROVED_DRAWING_STATUSES,
  REOPENABLE_DRAWING_STATUSES,
} from './engineering-drawing.constant';

import { randomUUID } from 'node:crypto';
import type { Transaction } from 'sequelize';
import { PlanTaskSyncService } from './plan-task-sync.service';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { assertPermissions } from '@Utilities/permission.utility';
import { Project } from '@Modules/project/entities/project.entity';
import type { DrawingPatch } from './engineering-drawing.repository';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { AppSettingService } from '@Modules/app-setting/app-setting.service';
import { ActivityLogService } from '@Modules/activity-log/activity-log.service';
import { EngineeringDrawingRepository } from './engineering-drawing.repository';
import { ProjectDriveService } from '@Modules/project-drive/project-drive.service';
import { APP_SETTING_KEYS } from '@Modules/app-setting/constants/app-setting.constant';
import { ActivityEntityType } from '@Modules/activity-log/constants/activity-log.constant';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';
import { ProjectMilestoneTriggerService } from '@Modules/project-bill/project-milestone-trigger.service';

@Injectable()
export class EngineeringDrawingService {
  constructor(
    private readonly drawings: EngineeringDrawingRepository,
    private readonly drive: ProjectDriveService,
    private readonly transactions: DatabaseTransactionService,
    private readonly activity: ActivityLogService,
    private readonly settings: AppSettingService,
    private readonly milestones: ProjectMilestoneTriggerService,
    private readonly planTasks: PlanTaskSyncService,
  ) {}

  /** The checklist an admin edited in settings, or the prototype default when none is stored. */
  private async currentChecklist(): Promise<string[]> {
    const stored = await this.settings.getByKey(
      APP_SETTING_KEYS.PLAN_CHECKLIST,
    );
    const items = Array.isArray(stored?.value)
      ? stored.value.filter(
          (item): item is string =>
            typeof item === 'string' && item.trim() !== '',
        )
      : [];
    return items.length > 0 ? items : [...DRAWING_CHECKLIST];
  }

  /** Collection stages that wait for plan approval or the start of execution fall due when the plan gets there. */
  private async reachMilestones(
    projectId: string,
    status: DrawingStatus,
    transaction: Transaction,
  ): Promise<void> {
    const event =
      status === 'ready' ? 'plans' : status === 'executing' ? 'exec' : null;
    if (event) await this.milestones.reach(projectId, event, transaction);
  }

  private async logPlanEvent(
    projectId: string,
    plan: Pick<EngineeringDrawing, 'id' | 'version'>,
    status: DrawingStatus,
    actor: IAuthorizedUser,
    detail: string,
    transaction: Transaction,
  ) {
    await this.reachMilestones(projectId, status, transaction);
    await this.planTasks.sync(projectId, status, actor.id, transaction);

    return this.activity.record(
      {
        entityType: ActivityEntityType.PLAN,
        entityId: plan.id,
        projectId,
        actorId: actor.id,
        text: `תוכנית גרסה ${plan.version}: ${DRAWING_STATUS_LOG_LABELS[status]}${detail ? ` — ${detail}` : ''}`,
      },
      transaction,
    );
  }

  private async requireProject(projectId: string) {
    if (!(await Project.findByPk(projectId, { attributes: ['id'] })))
      throw new NotFoundException('התיק אינו זמין');
  }

  listLatestPerProject() {
    return this.drawings.listLatestPerProject();
  }

  async list(projectId: string) {
    await this.requireProject(projectId);
    return this.drawings.list(projectId);
  }
  async pdf(projectId: string, id: string) {
    await this.requireProject(projectId);
    const data = await this.drawings.pdf(projectId, id);
    if (!data) throw new NotFoundException('התוכנית אינה זמינה');
    return data;
  }

  private event(
    actor: IAuthorizedUser,
    status: DrawingEvent['status'],
    note = '',
    recipient = '',
    checks: string[] = [],
  ): DrawingEvent {
    return {
      status,
      at: new Date().toISOString(),
      actorId: actor.id,
      actorName: [actor.firstName, actor.lastName].filter(Boolean).join(' '),
      note,
      recipient,
      checks,
    };
  }

  private review(
    actor: IAuthorizedUser,
    note: string | undefined,
    items: string[],
  ) {
    return {
      at: new Date().toISOString(),
      by: [actor.firstName, actor.lastName].filter(Boolean).join(' '),
      note: note?.trim() ?? '',
      items,
    };
  }

  /** Opens a plan in the `planning` state, before any file exists. */
  async start(projectId: string, actor: IAuthorizedUser) {
    await this.requireProject(projectId);
    return this.transactions.run(async (transaction) => {
      await this.transactions.lockKey(
        'engineering-drawing:' + projectId,
        transaction,
      );
      const [latest] = await this.drawings.list(projectId, true, transaction);
      if (latest?.status === 'planning') return latest;
      if (latest && !REOPENABLE_DRAWING_STATUSES.includes(latest.status))
        throw new ConflictException('כבר קיימת תוכנית פעילה בפרויקט');
      const plan: EngineeringDrawing = {
        id: randomUUID(),
        version: (latest?.version ?? 0) + 1,
        fileName: null,
        driveId: null,
        driveVersion: null,
        submitterId: actor.id,
        status: 'planning',
        quotationId: null,
        quotationVersion: null,
        ...blankPlanData(),
        checklist: await this.currentChecklist(),
        events: [this.event(actor, 'planning')],
      };
      await this.drawings.insert(projectId, plan, null, transaction);
      await this.logPlanEvent(
        projectId,
        plan,
        'planning',
        actor,
        '',
        transaction,
      );
      return plan;
    });
  }

  async submit(
    projectId: string,
    input: SubmitDrawingDto,
    actor: IAuthorizedUser,
  ) {
    await this.requireProject(projectId);
    const file = await this.drive.getProjectFileVersion(
      projectId,
      input.driveFileId,
    );
    if (!/\.pdf$/i.test(file.name))
      throw new BadRequestException('יש לבחור תוכנית PDF');
    const content = await this.drive.downloadProjectFile({
      projectId,
      fileId: file.id,
      maxBytes: 20 * 1024 * 1024,
      signal: AbortSignal.timeout(30000),
    });
    if (content.subarray(0, 5).toString() !== '%PDF-')
      throw new BadRequestException('הקובץ אינו PDF תקין');
    const confirmed = await this.drive.getProjectFileVersion(
      projectId,
      file.id,
    );
    if (confirmed.version !== file.version)
      throw new ConflictException('גרסת הקובץ השתנתה במהלך ההגשה');
    return this.transactions.run(async (transaction) => {
      await this.transactions.lockKey(
        'engineering-drawing:' + projectId,
        transaction,
      );
      const [latest] = await this.drawings.list(projectId, true, transaction);
      if (latest?.status === 'planning') {
        if (latest.version !== input.previousVersion + 1)
          throw new ConflictException(
            'יש לרענן את הגרסה הפעילה לפני הגשה נוספת',
          );
        if (
          await this.drawings.hasFile(
            projectId,
            file.id,
            file.version,
            transaction,
          )
        )
          throw new ConflictException('יש לבחור קובץ מתוקן או גרסה חדשה');
        const event = this.event(actor, 'review');
        const review = this.review(actor, input.note, latest.checklist);
        await this.drawings.attachFile(
          latest.id,
          {
            driveId: file.id,
            driveVersion: file.version,
            fileName: file.name,
            submitterId: actor.id,
            review,
          },
          content,
          event,
          transaction,
        );
        return {
          ...latest,
          review,
          status: event.status,
          driveId: file.id,
          driveVersion: file.version,
          fileName: file.name,
          submitterId: actor.id,
          events: [...latest.events, event],
        };
      }
      if (
        latest?.driveId === file.id &&
        latest.driveVersion === file.version &&
        latest.submitterId === actor.id &&
        latest.version === input.previousVersion + 1
      )
        return latest;
      if (
        (latest?.version ?? 0) !== input.previousVersion ||
        (latest && !REOPENABLE_DRAWING_STATUSES.includes(latest.status))
      ) {
        throw new ConflictException('יש לרענן את הגרסה הפעילה לפני הגשה נוספת');
      }
      if (
        latest &&
        (await this.drawings.hasFile(
          projectId,
          file.id,
          file.version,
          transaction,
        ))
      ) {
        throw new ConflictException('יש לבחור קובץ מתוקן או גרסה חדשה');
      }
      const drawing: EngineeringDrawing = {
        id: randomUUID(),
        version: input.previousVersion + 1,
        fileName: file.name,
        driveId: file.id,
        driveVersion: file.version,
        submitterId: actor.id,
        status: 'review',
        quotationId: null,
        quotationVersion: null,
        ...blankPlanData(),
        checklist: await this.currentChecklist(),
        events: [this.event(actor, 'review')],
        review: this.review(actor, input.note, await this.currentChecklist()),
      };
      await this.drawings.insert(projectId, drawing, content, transaction);
      await this.logPlanEvent(
        projectId,
        drawing,
        'review',
        actor,
        file.name,
        transaction,
      );
      return drawing;
    });
  }

  async decide(
    projectId: string,
    id: string,
    input: DrawingDecisionDto,
    actor: IAuthorizedUser,
  ) {
    const manager = input.action === 'approve' || input.action === 'return';
    assertPermissions(
      actor,
      manager
        ? PERMISSIONS.EXECUTION_PLANS_APPROVE
        : PERMISSIONS.EXECUTION_PLANS_SUBMIT,
    );
    await this.requireProject(projectId);
    return this.transactions.run(async (transaction) => {
      await this.transactions.lockKey(
        'engineering-drawing:' + projectId,
        transaction,
      );
      const [current] = await this.drawings.list(projectId, true, transaction);
      if (!current || current.id !== id)
        throw new ConflictException('קיימת גרסת תוכנית עדכנית יותר');
      if (manager && current.submitterId === actor.id)
        throw new ForbiddenException('נדרש אישור של גורם נוסף');
      const transition = DRAWING_TRANSITIONS[input.action];
      const note = input.note?.trim() ?? '';
      const recipient = input.recipient?.trim() ?? '';
      if (['return', 'correct'].includes(input.action) && !note)
        throw new BadRequestException('נדרש פירוט לתיקון');
      if (['reject'].includes(input.action) && !note)
        throw new BadRequestException('נדרש פירוט לתיקון');
      if (['send', 'resend'].includes(input.action) && !recipient)
        throw new BadRequestException('נדרש שם הנמען');
      if (
        input.action === 'complete' &&
        (input.checks?.length !== current.checklist.length ||
          !current.checklist.every((item) => input.checks?.includes(item)))
      )
        throw new BadRequestException('יש להשלים את כל בדיקות התוכנית');
      const event = this.event(
        actor,
        transition.to,
        note,
        recipient,
        input.action === 'complete' ? current.checklist : [],
      );
      const last = current.events.at(-1);
      if (
        current.status === transition.to &&
        last?.actorId === actor.id &&
        last.note === note &&
        last.recipient === recipient
      )
        return current;
      if (!(transition.from as readonly string[]).includes(current.status))
        throw new ConflictException('הסטטוס השתנה. יש לרענן את התוכנית');
      if (input.action === 'fixed') {
        const before = current.events.at(-2)?.status;
        if (before !== 'accepted' && before !== 'complete')
          throw new ConflictException(
            'התוכנית הוחזרה לפני אישור הלקוח. יש להגיש גרסה מתוקנת',
          );
      }
      const patch: DrawingPatch = {};
      let files = current.files;
      if (['send', 'resend', 'skip_client', 'execute'].includes(input.action))
        files = await this.freshFiles(projectId, current, actor, transaction);
      if (input.action === 'execute') {
        const missing = missingForExecution(files);
        if (missing.length > 0)
          throw new BadRequestException(`חסר: ${missing.join(', ')}`);
        patch.execSnapshot = snapshotPlanFiles(files);
        patch.driveDrift = null;
        patch.sends = [
          ...current.sends,
          {
            at: event.at,
            by: event.actorName,
            to: recipient,
            note,
            files: (['dwg', 'pdf', 'zip'] as const).flatMap((slot) =>
              files[slot]
                ? [{ title: files[slot].title, url: files[slot].url }]
                : [],
            ),
          },
        ];
      }
      if (['send', 'resend', 'skip_client'].includes(input.action))
        patch.clientSnapshot = snapshotPlanFiles(files);
      if (input.action === 'complete') patch.checks = current.checklist;
      if (
        Object.keys(patch).length > 0 &&
        patch.files === undefined &&
        files !== current.files
      )
        patch.files = files;
      await this.drawings.advance(id, event, transaction, patch);
      await this.logPlanEvent(
        projectId,
        current,
        event.status,
        actor,
        [recipient && `נמען: ${recipient}`, note].filter(Boolean).join(' · '),
        transaction,
      );
      return {
        ...current,
        ...patch,
        status: event.status,
        events: [...current.events, event],
      };
    });
  }

  private async scan(projectId: string) {
    return scanPlanFiles(await this.drive.listProjectFiles(projectId));
  }

  /** The plan's files after a fresh Drive read; the stored ones when Drive cannot be read. */
  private async freshFiles(
    projectId: string,
    plan: EngineeringDrawing,
    actor: IAuthorizedUser,
    transaction?: Transaction,
  ) {
    try {
      const result = syncPlanFiles(
        plan,
        await this.scan(projectId),
        this.actorName(actor),
      );
      if (result.changed.length > 0 && plan.status !== 'executing') {
        await this.drawings.patch(
          plan.id,
          { files: result.files, fileHistory: result.fileHistory },
          this.event(
            actor,
            plan.status,
            'סונכרן מהדרייב · ' + result.changed.join(' · '),
          ),
          transaction,
        );
        return result.files;
      }
    } catch {
      /* Drive is unreachable: the stored files decide */
    }
    return plan.files;
  }

  private actorName(actor: IAuthorizedUser) {
    return [actor.firstName, actor.lastName].filter(Boolean).join(' ');
  }

  private async latestOrThrow(
    projectId: string,
    id: string,
    transaction?: Transaction,
  ) {
    const [current] = await this.drawings.list(projectId, true, transaction);
    if (!current || current.id !== id)
      throw new ConflictException('קיימת גרסת תוכנית עדכנית יותר');
    return current;
  }

  /**
   * Reads the newest files from the project's Drive plan folders into the latest plan. A plan that
   * went to execution is frozen: changes in Drive are flagged as drift and logged instead.
   */
  async syncFiles(projectId: string, id: string, actor: IAuthorizedUser) {
    await this.requireProject(projectId);
    const [latest] = await this.drawings.list(projectId, true);
    const plan = (await this.drawings.list(projectId)).find((x) => x.id === id);
    if (!plan) throw new NotFoundException('התוכנית אינה זמינה');
    if (!latest || latest.id !== id) return plan;
    const result = syncPlanFiles(
      plan,
      await this.scan(projectId),
      this.actorName(actor),
    );
    const driftChanged =
      plan.status === 'executing' && result.changed.length > 0;
    if (result.changed.length === 0) return plan;
    const text =
      plan.status === 'executing'
        ? '⚠ שינוי בדרייב אחרי שליחה לביצוע: ' + result.changed.join(', ')
        : 'סונכרן מהדרייב · ' + result.changed.join(' · ');
    const event = this.event(actor, plan.status, text);
    await this.transactions.run(async (transaction) => {
      await this.drawings.patch(
        plan.id,
        {
          files: result.files,
          fileHistory: result.fileHistory,
          driveDrift: result.driveDrift,
        },
        event,
        transaction,
      );
      if (driftChanged)
        await this.activity.record(
          {
            entityType: ActivityEntityType.PLAN,
            entityId: plan.id,
            projectId,
            actorId: actor.id,
            text: `תוכנית גרסה ${plan.version}: ${text}`,
          },
          transaction,
        );
    });
    return {
      ...plan,
      files: result.files,
      fileHistory: result.fileHistory,
      driveDrift: result.driveDrift,
      events: [...plan.events, event],
    };
  }

  /** Saves the checklist items ticked so far (only while the checklist stage is open). */
  async saveChecks(
    projectId: string,
    id: string,
    checks: string[],
    actor: IAuthorizedUser,
  ) {
    await this.requireProject(projectId);
    return this.transactions.run(async (transaction) => {
      await this.transactions.lockKey(
        'engineering-drawing:' + projectId,
        transaction,
      );
      const current = await this.latestOrThrow(projectId, id, transaction);
      if (current.status !== 'accepted')
        throw new ConflictException('הצ׳קליסט נעול בסטטוס הנוכחי');
      if (!checks.every((item) => current.checklist.includes(item)))
        throw new BadRequestException('סעיף אינו ברשימת הבדיקה');
      const event =
        checks.length === current.checklist.length &&
        current.checks.length < current.checklist.length
          ? this.event(actor, current.status, 'הצ׳קליסט סומן במלואו')
          : null;
      await this.drawings.patch(current.id, { checks }, event, transaction);
      return {
        ...current,
        checks,
        events: event ? [...current.events, event] : current.events,
      };
    });
  }

  /** "Checked, no new version needed": the Drive files that changed after sending become the plan's files. */
  async acknowledgeDrift(
    projectId: string,
    id: string,
    actor: IAuthorizedUser,
  ) {
    assertPermissions(actor, PERMISSIONS.EXECUTION_PLANS_APPROVE);
    await this.requireProject(projectId);
    return this.transactions.run(async (transaction) => {
      await this.transactions.lockKey(
        'engineering-drawing:' + projectId,
        transaction,
      );
      const current = await this.latestOrThrow(projectId, id, transaction);
      if (!current.driveDrift || current.driveDrift.length === 0)
        throw new ConflictException('אין שינוי בדרייב לאישור');
      const files = { ...current.files };
      for (const drift of current.driveDrift)
        files[drift.slot] = {
          ...(files[drift.slot] ?? {
            at: new Date().toISOString(),
            by: this.actorName(actor),
            ver: current.version,
          }),
          id: drift.id,
          title: drift.title,
          url: drift.url,
          folder: drift.folder,
          modified: drift.modified,
        };
      const event = this.event(
        actor,
        current.status,
        'השינוי בדרייב נבדק – לא נדרש עדכון גרסה',
      );
      const driftAcks = [
        ...current.driftAcks,
        {
          at: event.at,
          by: event.actorName,
          items: current.driveDrift,
        },
      ];
      await this.drawings.patch(
        current.id,
        { files, driveDrift: null, driftAcks },
        event,
        transaction,
      );
      return {
        ...current,
        files,
        driftAcks,
        driveDrift: null,
        events: [...current.events, event],
      };
    });
  }

  /** Cancels a plan that was never sent to execution. */
  async cancel(projectId: string, id: string, actor: IAuthorizedUser) {
    await this.requireProject(projectId);
    await this.transactions.run(async (transaction) => {
      await this.transactions.lockKey(
        'engineering-drawing:' + projectId,
        transaction,
      );
      const current = await this.latestOrThrow(projectId, id, transaction);
      if (current.status === 'executing' || current.sends.length > 0)
        throw new ConflictException('תוכנית שנשלחה לביצוע אי אפשר לבטל');
      await this.drawings.remove(current.id, transaction);
      await this.activity.record(
        {
          entityType: ActivityEntityType.PLAN,
          entityId: current.id,
          projectId,
          actorId: actor.id,
          text: `תוכנית גרסה ${current.version} בוטלה`,
        },
        transaction,
      );
    });
  }

  /** A plan is approved once a manager approved it; it is independent of any quotation. */
  async assertApprovedForFile(projectId: string, driveFileId: string) {
    const [latest] = await this.drawings.list(projectId, true);
    if (
      !latest ||
      latest.driveId !== driveFileId ||
      !APPROVED_DRAWING_STATUSES.includes(latest.status)
    )
      throw new ConflictException('התוכנית שנבחרה לא אושרה בלשונית תכניות');
    const file = await this.drive.getProjectFileVersion(projectId, driveFileId);
    if (file.version !== latest.driveVersion)
      throw new ConflictException(
        'קובץ התוכנית השתנה מאז האישור. יש להגיש גרסה חדשה',
      );
    return latest;
  }
}
