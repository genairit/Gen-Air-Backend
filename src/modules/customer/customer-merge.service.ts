import {
  Inject,
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { ProviderNames } from '@Providers/database/provider-names';

export interface ICustomerMergeResult {
  tasks: number;
  projects: number;
  contacts: number;
  quotations: number;
}

interface IMergeCustomerRow {
  id: string;
  taxId: string | null;
  priorityId: string | null;
}

/** Folds a duplicate customer into another one: every link moves to the kept customer, the duplicate is removed. */
@Injectable()
export class CustomerMergeService {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  async merge(keepId: string, dropId: string): Promise<ICustomerMergeResult> {
    if (keepId === dropId) {
      throw new BadRequestException('לא ניתן לאחד לקוח עם עצמו');
    }

    return this.sequelize.transaction(async (transaction) => {
      const run = <T extends object>(
        sql: string,
        extra: Record<string, string | null> = {},
      ) =>
        this.sequelize.query<T>(sql, {
          transaction,
          type: QueryTypes.SELECT,
          bind: { keep: keepId, drop: dropId, ...extra },
        });
      const count = async (sql: string): Promise<number> =>
        (
          await run<{ n: number }>(
            `WITH moved AS (${sql} RETURNING 1) SELECT COUNT(*)::int AS n FROM moved`,
          )
        )[0].n;

      const rows = await run<IMergeCustomerRow>(
        `SELECT id, priority_id AS "priorityId", tax_id AS "taxId" FROM customers
          WHERE id IN ($keep, $drop) AND deleted_at IS NULL FOR UPDATE`,
      );
      if (rows.length !== 2) {
        throw new NotFoundException('אחד הלקוחות לא נמצא');
      }
      if (rows.find((row) => row.id === dropId)?.priorityId) {
        throw new ConflictException(
          'הלקוח לאיחוד מסונכרן עם Priority – יש להשאיר אותו ולמזג אליו',
        );
      }

      // the duplicate's tax id is unique: clear it before the kept customer may take it
      const dropTaxId = rows.find((row) => row.id === dropId)?.taxId ?? null;
      await run('UPDATE customers SET tax_id = NULL WHERE id = $drop');
      await run(
        `UPDATE customers k SET
           tax_id = COALESCE(k.tax_id, $taxId::varchar),
           phone = COALESCE(NULLIF(k.phone, ''), d.phone),
           email = COALESCE(k.email, d.email),
           contact_name = COALESCE(NULLIF(k.contact_name, ''), d.contact_name),
           address = CASE WHEN k.address = '' THEN d.address ELSE k.address END,
           updated_at = now()
          FROM customers d WHERE k.id = $keep AND d.id = $drop`,
        { taxId: dropTaxId },
      );

      // contacts equal to one the kept customer already has would break the active-tuple unique index
      await run(
        `UPDATE customer_contacts c SET deleted_at = now()
          WHERE c.customer_id = $drop AND c.deleted_at IS NULL AND EXISTS (
            SELECT 1 FROM customer_contacts k WHERE k.customer_id = $keep AND k.deleted_at IS NULL
              AND k.name = c.name AND COALESCE(k.phone, '') = COALESCE(c.phone, '')
              AND COALESCE(k.email, '') = COALESCE(c.email, '') AND COALESCE(k.role, '') = COALESCE(c.role, ''))`,
      );
      const contacts = await count(
        'UPDATE customer_contacts SET customer_id = $keep WHERE customer_id = $drop AND deleted_at IS NULL',
      );
      const projects = await count(
        'UPDATE projects SET customer_id = $keep WHERE customer_id = $drop',
      );
      const quotations = await count(
        'UPDATE quotations SET customer_id = $keep WHERE customer_id = $drop',
      );
      const tasks = await count(
        'UPDATE tasks SET customer_id = $keep WHERE customer_id = $drop',
      );
      await run(
        `UPDATE customers SET deleted_at = now(), updated_at = now() WHERE id = $drop`,
      );

      return { projects, quotations, tasks, contacts };
    });
  }
}
