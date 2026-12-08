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

      // retire the duplicate first: the tax id is only unique among live customers, so the kept one may take it
      // while the duplicate keeps its own value for a later restore from the trash
      const dropTaxId = rows.find((row) => row.id === dropId)?.taxId ?? null;
      await run(
        'UPDATE customers SET deleted_at = now(), updated_at = now() WHERE id = $drop',
      );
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

      // contacts equal to one the kept customer already has would break the active-tuple unique index:
      // map them onto the kept contact, repoint everything that references them, then retire them
      await run(
        'CREATE TEMP TABLE merge_contact_map (dup_id uuid, keep_id uuid) ON COMMIT DROP',
      );
      await run(
        `INSERT INTO merge_contact_map (dup_id, keep_id)
          SELECT c.id AS dup_id, (SELECT k.id FROM customer_contacts k
              WHERE k.customer_id = $keep AND k.deleted_at IS NULL
                AND k.name = c.name AND COALESCE(k.phone, '') = COALESCE(c.phone, '')
                AND COALESCE(k.email, '') = COALESCE(c.email, '') AND COALESCE(k.role, '') = COALESCE(c.role, '')
              ORDER BY k.created_at LIMIT 1) AS keep_id
            FROM customer_contacts c WHERE c.customer_id = $drop AND c.deleted_at IS NULL`,
      );
      await run('DELETE FROM merge_contact_map WHERE keep_id IS NULL');
      await run(
        `DELETE FROM project_contact_links l USING merge_contact_map m
          WHERE l.contact_id = m.dup_id AND EXISTS (
            SELECT 1 FROM project_contact_links o WHERE o.project_id = l.project_id AND o.contact_id = m.keep_id)`,
      );
      await run(
        `UPDATE project_contact_links l SET contact_id = m.keep_id, updated_at = now()
          FROM merge_contact_map m WHERE l.contact_id = m.dup_id`,
      );
      await run(
        `UPDATE quotation_execution_emails e SET architect_contact_id = m.keep_id
          FROM merge_contact_map m WHERE e.architect_contact_id = m.dup_id`,
      );
      await run(
        `UPDATE customer_contacts c SET deleted_at = now()
          FROM merge_contact_map m WHERE c.id = m.dup_id`,
      );
      const contacts = await count(
        'UPDATE customer_contacts SET customer_id = $keep WHERE customer_id = $drop AND deleted_at IS NULL',
      );
      const quotations = await count(
        'UPDATE quotations SET customer_id = $keep WHERE customer_id = $drop',
      );
      const projects = await count(
        'UPDATE projects SET customer_id = $keep WHERE customer_id = $drop',
      );
      const tasks = await count(
        'UPDATE tasks SET customer_id = $keep WHERE customer_id = $drop',
      );
      await run(
        `UPDATE activity_logs SET entity_id = $keep WHERE entity_type = 'customer' AND entity_id = $drop`,
      );

      return { projects, quotations, tasks, contacts };
    });
  }
}
