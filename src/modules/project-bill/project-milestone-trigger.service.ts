import type { Transaction } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { Inject, Injectable } from '@nestjs/common';
import { ProviderNames } from '@Providers/database/provider-names';
import type { MilestoneTriggerType } from './constants/project-payment-milestone.constant';

/** Marks the collection stages that wait for an event as reached once that event happens (prototype MS_TRIG). */
@Injectable()
export class ProjectMilestoneTriggerService {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  /** Returns how many stages became reached. Stages live on the building, so an apartment resolves to its parent. */
  async reach(
    projectId: string,
    event: MilestoneTriggerType,
    transaction?: Transaction,
  ): Promise<number> {
    const [, meta] = await this.sequelize.query(
      `UPDATE project_payment_milestones SET is_reached = true, updated_at = now()
        WHERE trigger_event = $event AND is_reached = false
          AND project_id = (SELECT COALESCE(parent_project_id, id) FROM projects WHERE id = $projectId)`,
      { bind: { event, projectId }, transaction },
    );

    return typeof meta === 'object' && meta && 'rowCount' in meta
      ? Number((meta as { rowCount: number }).rowCount)
      : 0;
  }
}
