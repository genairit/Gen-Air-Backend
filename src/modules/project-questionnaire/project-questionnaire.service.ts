import type {
  IProjectQuestionnaire,
  IProjectQuestionnaireResponse,
} from './project-questionnaire.interface';

import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { ProviderNames } from '@Providers/database/provider-names';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { SaveProjectQuestionnaireDto } from './dto/save-project-questionnaire.dto';

const KEYS: (keyof IProjectQuestionnaire)[] = [
  'tenantChanges',
  'lightingLowering',
  'mamad',
  'standardBrand',
  'payWith',
  'payHow',
  'sprinklers',
  'special',
  'coordinatorName',
  'coordinatorPhone',
];

/** The fixed building questions: stored per building, shown on every apartment of it. */
@Injectable()
export class ProjectQuestionnaireService {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  async get(projectId: string): Promise<IProjectQuestionnaireResponse> {
    await this.assertBuilding(projectId);
    const [row] = await this.sequelize.query<{
      answers: Partial<IProjectQuestionnaire>;
      updatedAt: string;
    }>(
      `SELECT answers, updated_at AS "updatedAt" FROM project_questionnaires WHERE project_id = $id`,
      { type: QueryTypes.SELECT, bind: { id: projectId } },
    );

    return { answers: row?.answers ?? null, updatedAt: row?.updatedAt ?? null };
  }

  async save(
    projectId: string,
    input: SaveProjectQuestionnaireDto,
    userId: string,
  ): Promise<IProjectQuestionnaireResponse> {
    await this.assertBuilding(projectId);
    const answers: Partial<IProjectQuestionnaire> = {};
    for (const key of KEYS) {
      const value = input[key]?.trim();
      if (value) answers[key] = value;
    }
    await this.sequelize.query(
      `INSERT INTO project_questionnaires (project_id, answers, updated_by, updated_at)
       VALUES ($id, $answers::jsonb, $user, now())
       ON CONFLICT (project_id) DO UPDATE
         SET answers = EXCLUDED.answers, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      {
        type: QueryTypes.INSERT,
        bind: { id: projectId, answers: JSON.stringify(answers), user: userId },
      },
    );

    return this.get(projectId);
  }

  private async assertBuilding(projectId: string): Promise<void> {
    const rows = await this.sequelize.query(
      `SELECT 1 FROM projects WHERE id = $id AND deleted_at IS NULL AND parent_project_id IS NULL`,
      { type: QueryTypes.SELECT, bind: { id: projectId } },
    );
    if (rows.length === 0) {
      throw new NotFoundException('הפרויקט לא נמצא');
    }
  }
}
