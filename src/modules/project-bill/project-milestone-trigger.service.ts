import type { Transaction } from 'sequelize';
import { OnEvent } from '@nestjs/event-emitter';
import { Sequelize } from 'sequelize-typescript';
import { Inject, Injectable } from '@nestjs/common';
import { TypedLogger } from '@Logger/logger.service';
import { DOMAIN_EVENTS } from '@Constants/domain-events.constant';
import { ProviderNames } from '@Providers/database/provider-names';
import type { MilestoneTriggerType } from './constants/project-payment-milestone.constant';

/** Marks the collection stages that wait for an event as reached once that event happens (prototype MS_TRIG). */
@Injectable()
export class ProjectMilestoneTriggerService {
  private readonly logger = new TypedLogger(
    ProjectMilestoneTriggerService.name,
  );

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

  /** A finished project (phase "done") has supplied its equipment and ended: both stages fall due (prototype execFinished). */
  @OnEvent(DOMAIN_EVENTS.PROJECT_PHASE_DONE)
  async onPhaseDone({ projectId }: { projectId: string }): Promise<void> {
    try {
      await this.reach(projectId, 'supply');
      await this.reach(projectId, 'end');
    } catch (error) {
      this.logger.error({
        error: error instanceof Error ? error.message : String(error),
        message: 'Milestone triggers after project completion failed',
        projectId,
      });
    }
  }
}
