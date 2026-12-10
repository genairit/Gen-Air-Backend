import {
  Inject,
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';

import {
  EXECUTION_STAGES,
  type IExecutionStageDefinition,
} from './project-execution.constant';

import type {
  IExecutionRow,
  IExecutionMark,
  IProjectExecution,
  IExecutionTeamMember,
} from './project-execution.interface';

import { QueryTypes } from 'sequelize';
import { randomBytes } from 'node:crypto';
import { Sequelize } from 'sequelize-typescript';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ProviderNames } from '@Providers/database/provider-names';
import type { SaveExecutionTeamDto } from './dto/save-execution-team.dto';
import type { SaveExecutionNotesDto } from './dto/save-execution-notes.dto';
import type { SaveExecutionTermsDto } from './dto/save-execution-terms.dto';
import type { SaveExecutionMarksDto } from './dto/save-execution-marks.dto';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { ActivityLogService } from '@Modules/activity-log/activity-log.service';
import { ActivityEntityType } from '@Modules/activity-log/constants/activity-log.constant';

interface IProjectRow {
  id: string;
  buildingId: string;
  isBuilding: boolean;
}

/** Per-apartment execution checklist of a building: who ticked which work item, and the team allowed to tick. */
@Injectable()
export class ProjectExecutionService {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
    private readonly activity: ActivityLogService,
  ) {}

  async get(
    projectId: string,
    user: IAuthorizedUser,
  ): Promise<IProjectExecution> {
    const project = await this.project(projectId);
    const team = await this.team(project.buildingId);
    const rows = await this.rows(project);
    const stages = await this.stages(project.buildingId);
    const isManager = user.permissions.includes(PERMISSIONS.SETTINGS_MANAGE);

    return {
      buildingId: project.buildingId,
      team,
      rows,
      stages,
      canEditTeam: isManager && project.isBuilding,
      canEditTerms: isManager && project.isBuilding,
      canMark: isManager || team.some((member) => member.userId === user.id),
    };
  }

  async setMarks(
    projectId: string,
    input: SaveExecutionMarksDto,
    user: IAuthorizedUser,
  ): Promise<IProjectExecution> {
    const project = await this.project(projectId);
    const current = await this.get(projectId, user);
    if (!current.canMark) {
      throw new ForbiddenException('רק אנשי הביצוע של הפרויקט מסמנים ביצוע');
    }
    if (
      project.isBuilding &&
      current.rows.some((row) => row.projectId !== projectId)
    ) {
      throw new BadRequestException('יש לסמן ביצוע בדירה עצמה');
    }
    const known = new Set(
      current.stages.flatMap((stage) => stage.items.map((item) => item.key)),
    );
    if (input.itemKeys.some((key) => !known.has(key))) {
      throw new BadRequestException('סעיף ביצוע לא מוכר');
    }
    const state = input.state ?? null;
    const bind = { id: projectId, keys: input.itemKeys, user: user.id };
    if (state === null) {
      await this.sequelize.query(
        'DELETE FROM project_execution_marks WHERE project_id = $id AND item_key = ANY($keys::text[])',
        { type: QueryTypes.DELETE, bind },
      );
    } else {
      await this.sequelize.query(
        `INSERT INTO project_execution_marks (project_id, item_key, state, marked_by, marked_at)
         SELECT $id, key, $state, $user, now() FROM unnest($keys::text[]) AS key
         ON CONFLICT (project_id, item_key) DO UPDATE
           SET state = EXCLUDED.state, marked_by = EXCLUDED.marked_by, marked_at = now()`,
        { type: QueryTypes.INSERT, bind: { ...bind, state } },
      );
    }

    return this.get(projectId, user);
  }

  /** Execution note and pipe metres of one apartment (or of a building without apartments). */
  async setNotes(
    projectId: string,
    input: SaveExecutionNotesDto,
    user: IAuthorizedUser,
  ): Promise<IProjectExecution> {
    const project = await this.project(projectId);
    const current = await this.get(projectId, user);
    if (!current.canMark) {
      throw new ForbiddenException(
        'רק אנשי הביצוע של הפרויקט רושמים הערות ביצוע',
      );
    }
    if (
      project.isBuilding &&
      current.rows.some((row) => row.projectId !== projectId)
    ) {
      throw new BadRequestException('יש לרשום הערת ביצוע בדירה עצמה');
    }
    const previous = current.rows.find((row) => row.projectId === projectId);
    const note =
      'note' in input ? input.note?.trim() || null : (previous?.note ?? null);
    const pipeIn =
      'pipeIn' in input
        ? input.pipeIn?.trim() || null
        : (previous?.pipeIn ?? null);
    if (pipeIn !== null && !/^\d+(\.\d+)?$/.test(pipeIn)) {
      throw new BadRequestException('מ״א צנרת פנים חייב להיות מספר');
    }
    await this.sequelize.query(
      `INSERT INTO project_execution_notes (project_id, note, pipe_in, updated_by, updated_at)
       VALUES ($id, $note, $pipeIn, $user, now())
       ON CONFLICT (project_id) DO UPDATE
         SET note = EXCLUDED.note, pipe_in = EXCLUDED.pipe_in,
             updated_by = EXCLUDED.updated_by, updated_at = now()`,
      {
        type: QueryTypes.INSERT,
        bind: { id: projectId, note, pipeIn, user: user.id },
      },
    );
    await this.activity.recordEvent(
      ActivityEntityType.PROJECT,
      projectId,
      `ביצוע: ${note ? 'הערת ביצוע עודכנה' : 'הערת ביצוע נוקתה'}${pipeIn ? ` · מ״א צנרת פנים ${pipeIn}` : ''}`,
      user.id,
      project.buildingId,
    );

    return this.get(projectId, user);
  }

  async setTeam(
    projectId: string,
    input: SaveExecutionTeamDto,
    user: IAuthorizedUser,
  ): Promise<IProjectExecution> {
    const project = await this.project(projectId);
    if (!project.isBuilding) {
      throw new BadRequestException('צוות הביצוע נקבע בבניין');
    }
    const found = await this.sequelize.query<{ id: string }>(
      'SELECT id FROM users WHERE id = ANY($ids::uuid[]) AND deleted_at IS NULL',
      { type: QueryTypes.SELECT, bind: { ids: input.userIds } },
    );
    if (found.length !== input.userIds.length) {
      throw new BadRequestException('אחד העובדים לא נמצא');
    }
    await this.sequelize.transaction(async (transaction) => {
      await this.sequelize.query(
        'DELETE FROM project_execution_team WHERE project_id = $id',
        { transaction, type: QueryTypes.DELETE, bind: { id: projectId } },
      );
      await this.sequelize.query(
        `INSERT INTO project_execution_team (project_id, user_id)
         SELECT $id, unnest($ids::uuid[])`,
        {
          transaction,
          type: QueryTypes.INSERT,
          bind: { id: projectId, ids: input.userIds },
        },
      );
    });

    return this.get(projectId, user);
  }

  /** Rewrites the building's stages; an item whose text is unchanged keeps its key, so its marks survive. */
  async setTerms(
    projectId: string,
    input: SaveExecutionTermsDto,
    user: IAuthorizedUser,
  ): Promise<IProjectExecution> {
    const project = await this.project(projectId);
    if (!project.isBuilding) {
      throw new BadRequestException('שלבי הביצוע נקבעים בבניין');
    }
    const existing = new Map(
      (await this.stages(project.buildingId))
        .flatMap((stage) => stage.items)
        .map((item) => [item.label, item.key]),
    );
    const used = new Set<string>();
    const keyFor = (label: string): string => {
      let key = existing.get(label);
      while (!key || used.has(key)) {
        key = `x${randomBytes(4).toString('hex')}`;
      }
      used.add(key);

      return key;
    };
    const stages: IExecutionStageDefinition[] = input.stages.map(
      (stage, index) => ({
        id: `s${index + 1}`,
        name: stage.name.trim(),
        pct: stage.pct,
        items: stage.items.map((label) => ({
          label: label.trim(),
          key: keyFor(label.trim()),
        })),
      }),
    );
    await this.sequelize.query(
      `INSERT INTO project_execution_terms (project_id, stages, updated_by, updated_at)
       VALUES ($id, $stages::jsonb, $user, now())
       ON CONFLICT (project_id) DO UPDATE
         SET stages = EXCLUDED.stages, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      {
        type: QueryTypes.INSERT,
        bind: {
          id: project.buildingId,
          user: user.id,
          stages: JSON.stringify(stages),
        },
      },
    );

    await this.activity.recordEvent(
      ActivityEntityType.PROJECT,
      project.buildingId,
      `עודכנו שלבי הביצוע והתשלום (${stages.length} שלבים, ${stages.reduce((sum, stage) => sum + stage.pct, 0)}%)`,
      user.id,
      project.buildingId,
    );

    return this.get(projectId, user);
  }

  private async stages(
    buildingId: string,
  ): Promise<IExecutionStageDefinition[]> {
    const [row] = await this.sequelize.query<{
      stages: IExecutionStageDefinition[];
    }>('SELECT stages FROM project_execution_terms WHERE project_id = $id', {
      type: QueryTypes.SELECT,
      bind: { id: buildingId },
    });

    return row?.stages ?? EXECUTION_STAGES;
  }

  private async project(projectId: string): Promise<IProjectRow> {
    const [row] = await this.sequelize.query<IProjectRow>(
      `SELECT id, COALESCE(parent_project_id, id) AS "buildingId",
              parent_project_id IS NULL AS "isBuilding"
         FROM projects WHERE id = $id AND deleted_at IS NULL`,
      { type: QueryTypes.SELECT, bind: { id: projectId } },
    );
    if (!row) {
      throw new NotFoundException('הפרויקט לא נמצא');
    }

    return row;
  }

  private team(buildingId: string): Promise<IExecutionTeamMember[]> {
    return this.sequelize.query<IExecutionTeamMember>(
      `SELECT u.id AS "userId", u.first_name || ' ' || u.last_name AS name
         FROM project_execution_team t JOIN users u ON u.id = t.user_id
        WHERE t.project_id = $id AND u.deleted_at IS NULL ORDER BY name`,
      { type: QueryTypes.SELECT, bind: { id: buildingId } },
    );
  }

  /** A building shows its apartments (or itself when it has none); an apartment shows only its own row. */
  private async rows(project: IProjectRow): Promise<IExecutionRow[]> {
    const projects = await this.sequelize.query<Omit<IExecutionRow, 'marks'>>(
      `SELECT p.id AS "projectId", p.name, p.customer_floor AS floor,
              p.customer_apartment AS apartment, n.note, n.pipe_in AS "pipeIn"
         FROM projects p LEFT JOIN project_execution_notes n ON n.project_id = p.id
        WHERE p.deleted_at IS NULL AND (
          ($isBuilding AND (p.parent_project_id = $id
             OR (p.id = $id AND NOT EXISTS (
                  SELECT 1 FROM projects c WHERE c.parent_project_id = $id AND c.deleted_at IS NULL))))
          OR (NOT $isBuilding AND p.id = $id))
        ORDER BY p.customer_floor NULLS LAST, p.customer_apartment NULLS LAST, p.name`,
      {
        type: QueryTypes.SELECT,
        bind: { id: project.id, isBuilding: project.isBuilding },
      },
    );
    const marks = await this.sequelize.query<
      { projectId: string; itemKey: string } & IExecutionMark
    >(
      `SELECT m.project_id AS "projectId", m.item_key AS "itemKey", m.state,
              m.marked_at AS at, u.first_name || ' ' || u.last_name AS by
         FROM project_execution_marks m LEFT JOIN users u ON u.id = m.marked_by
        WHERE m.project_id = ANY($ids::uuid[])`,
      {
        type: QueryTypes.SELECT,
        bind: { ids: projects.map((row) => row.projectId) },
      },
    );

    return projects.map((row) => ({
      ...row,
      marks: Object.fromEntries(
        marks
          .filter((mark) => mark.projectId === row.projectId)
          .map((mark) => [
            mark.itemKey,
            { state: mark.state, by: mark.by ?? '', at: mark.at },
          ]),
      ),
    }));
  }
}
