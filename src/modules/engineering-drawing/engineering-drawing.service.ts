import {
  Injectable,
  ConflictException,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';

import type {
  SubmitDrawingDto,
  DrawingDecisionDto,
} from './engineering-drawing.dto';

import {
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
        await this.drawings.attachFile(
          latest.id,
          {
            driveId: file.id,
            driveVersion: file.version,
            fileName: file.name,
            submitterId: actor.id,
          },
          content,
          event,
          transaction,
        );
        return {
          ...latest,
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
        checklist: await this.currentChecklist(),
        events: [this.event(actor, 'review')],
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
      if (input.action === 'send' && !recipient)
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
      if (current.status !== transition.from)
        throw new ConflictException('הסטטוס השתנה. יש לרענן את התוכנית');
      await this.drawings.advance(id, event, transaction);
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
        status: event.status,
        events: [...current.events, event],
      };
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
