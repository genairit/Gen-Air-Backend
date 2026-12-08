import {
  Inject,
  Injectable,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import {
  TRASH_SOURCES,
  TRASH_MAX_ROWS,
  type TrashKindType,
} from './trash.constant';

import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import type { ITrashEntry } from './trash.interface';
import { ProviderNames } from '@Providers/database/provider-names';

const UNIQUE_VIOLATION = 'SequelizeUniqueConstraintError';

@Injectable()
export class TrashService {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  /** Soft-deleted customers, projects, quotations and tasks, newest deletion first. */
  async list(): Promise<ITrashEntry[]> {
    const selects = Object.entries(TRASH_SOURCES).map(
      ([kind, { table, title }]) =>
        `SELECT id::text AS id, '${kind}' AS kind, ${title}::text AS title,
                deleted_at AS "deletedAt"
           FROM ${table} WHERE deleted_at IS NOT NULL`,
    );

    return this.sequelize.query<ITrashEntry>(
      `SELECT * FROM (${selects.join(' UNION ALL ')}) AS trash
        ORDER BY "deletedAt" DESC LIMIT ${TRASH_MAX_ROWS}`,
      { type: QueryTypes.SELECT },
    );
  }

  async restore(kind: TrashKindType, id: string): Promise<void> {
    const { table } = TRASH_SOURCES[kind];
    try {
      const [rows] = await this.sequelize.query(
        `UPDATE ${table} SET deleted_at = NULL
          WHERE id = $id AND deleted_at IS NOT NULL RETURNING id`,
        { bind: { id } },
      );
      if (Array.isArray(rows) && rows.length === 0) {
        throw new NotFoundException('הפריט אינו בסל המחזור');
      }
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      if (error instanceof Error && error.name === UNIQUE_VIOLATION) {
        throw new ConflictException(
          'כבר קיים פריט פעיל באותו שם או מספר – אי אפשר לשחזר',
        );
      }
      throw error;
    }
  }
}
