import { Sequelize } from 'sequelize-typescript';
import { Inject, Injectable } from '@nestjs/common';
import { QueryTypes, type Transaction } from 'sequelize';
import { ProviderNames } from '@Providers/database/provider-names';
import { ActivityLogService } from '@Modules/activity-log/activity-log.service';
import { ActivityEntityType } from '@Modules/activity-log/constants/activity-log.constant';
import { ProjectMilestoneTriggerService } from '@Modules/project-bill/project-milestone-trigger.service';

export const UNIT_STATUS = {
  NOT_CONTACTED: 'טרם פנינו',
  IN_PROGRESS: 'בטיפול',
  UPGRADE: 'מאושר – שדרוג',
  STANDARD: 'מאושר – סטנדרט',
  NO_AC: 'לא לוקח מיזוג',
} as const;

/** Statuses an apartment keeps once the customer decided; automatic moves never overwrite them. */
export const CLOSED_UNIT_STATUSES: readonly string[] = [
  UNIT_STATUS.UPGRADE,
  UNIT_STATUS.STANDARD,
  UNIT_STATUS.NO_AC,
];

export type TUnitStatusEvent = 'sent' | 'accepted';

interface IMovedUnit {
  id: string;
  next: string;
  previous: string | null;
}

/** Apartment status follows its quote (prototype `syncUnitStatus`): sent → "בטיפול", accepted → approved. */
@Injectable()
export class UnitStatusSyncService {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
    private readonly activity: ActivityLogService,
    private readonly milestones: ProjectMilestoneTriggerService,
  ) {}

  async sync(
    quotationId: string,
    event: TUnitStatusEvent,
    actorId: string,
    transaction: Transaction,
  ): Promise<void> {
    const accepted = event === 'accepted';
    if (accepted) {
      await this.markSigned(quotationId, transaction);
    }
    const moved = await this.sequelize.query<IMovedUnit>(
      `UPDATE projects p SET unit_status = (
           CASE WHEN $accepted THEN
             CASE WHEN q.apartment_offer_type = 'standard' THEN $standard ELSE $upgrade END
           ELSE $inProgress END), updated_at = now()
         FROM quotations q, (SELECT p2.id, p2.unit_status FROM projects p2) old
        WHERE q.id = $quotationId AND p.id = q.project_id AND p.parent_project_id IS NOT NULL
          AND p.deleted_at IS NULL AND old.id = p.id
          AND (p.unit_status IS NULL OR p.unit_status <> ALL($closed::text[]))
          AND ($accepted OR p.unit_status IS NULL OR p.unit_status IN ($notContacted, $inProgress))
          AND p.unit_status IS DISTINCT FROM (
           CASE WHEN $accepted THEN
             CASE WHEN q.apartment_offer_type = 'standard' THEN $standard ELSE $upgrade END
           ELSE $inProgress END)
       RETURNING p.id, old.unit_status AS previous, p.unit_status AS next`,
      {
        transaction,
        type: QueryTypes.SELECT,
        bind: {
          accepted,
          quotationId,
          standard: UNIT_STATUS.STANDARD,
          upgrade: UNIT_STATUS.UPGRADE,
          inProgress: UNIT_STATUS.IN_PROGRESS,
          notContacted: UNIT_STATUS.NOT_CONTACTED,
          closed: [...CLOSED_UNIT_STATUSES],
        },
      },
    );
    for (const unit of moved) {
      await this.activity.recordEvent(
        ActivityEntityType.PROJECT,
        unit.id,
        `סטטוס הדירה: ${unit.previous ?? UNIT_STATUS.NOT_CONTACTED} ← ${unit.next} (${accepted ? 'ההצעה אושרה' : 'ההצעה נשלחה'})`,
        actorId,
        unit.id,
      );
    }
  }

  /** An accepted quote is the signing: collection stages waiting for "בחתימה / מקדמה" fall due (prototype MS_TRIG sign). */
  private async markSigned(
    quotationId: string,
    transaction: Transaction,
  ): Promise<void> {
    const rows = await this.sequelize.query<{ projectId: string | null }>(
      `SELECT project_id AS "projectId" FROM quotations WHERE id = $quotationId`,
      { transaction, type: QueryTypes.SELECT, bind: { quotationId } },
    );
    const projectId = rows[0]?.projectId;
    if (projectId) {
      await this.milestones.reach(projectId, 'sign', transaction);
    }
  }
}
