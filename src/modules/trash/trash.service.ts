import {
  Inject,
  Injectable,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import {
  TRASH_SOURCES,
  TRASH_PARENTS,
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
    const parentsLive = TRASH_PARENTS[kind]
      .map(
        ({ column, table: parent }) =>
          `AND (${column} IS NULL OR EXISTS (SELECT 1 FROM ${parent} p WHERE p.id = ${table}.${column} AND p.deleted_at IS NULL))`,
      )
      .join(' ');
    // a restored quotation gets a new version so an editor holding the pre-delete version cannot overwrite it
    const bump = kind === 'quotation' ? ', version = version + 1' : '';
    try {
      const [rows] = await this.sequelize.query(
        `UPDATE ${table} SET deleted_at = NULL${bump}
          WHERE id = $id AND deleted_at IS NOT NULL ${parentsLive} RETURNING id`,
        { bind: { id } },
      );
      if (Array.isArray(rows) && rows.length === 0) {
        const [trashed] = await this.sequelize.query(
          `SELECT 1 FROM ${table} WHERE id = $id AND deleted_at IS NOT NULL`,
          { bind: { id } },
        );
        if (Array.isArray(trashed) && trashed.length > 0) {
          throw new ConflictException(
            'יש לשחזר קודם את הלקוח או הפרויקט המקושר',
          );
        }
        throw new NotFoundException('הפריט אינו בסל המחזור');
      }
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof ConflictException
      ) {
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
