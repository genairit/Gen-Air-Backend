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

export interface IContactMergeResult {
  projectLinks: number;
  quotationEmails: number;
}

/** Folds a duplicate directory contact into another: links move, empty details are filled, the duplicate is archived. */
@Injectable()
export class CustomerContactMergeService {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  async merge(keepId: string, dropId: string): Promise<IContactMergeResult> {
    if (keepId === dropId) {
      throw new BadRequestException('לא ניתן לאחד איש קשר עם עצמו');
    }

    return this.sequelize
      .transaction(async (transaction) => {
        const run = <T extends object>(sql: string) =>
          this.sequelize.query<T>(sql, {
            transaction,
            type: QueryTypes.SELECT,
            bind: { keep: keepId, drop: dropId },
          });
        const count = async (sql: string): Promise<number> =>
          (
            await run<{ n: number }>(
              `WITH changed AS (${sql} RETURNING 1) SELECT COUNT(*)::int AS n FROM changed`,
            )
          )[0].n;

        const found = await run<{ id: string }>(
          `SELECT id FROM customer_contacts WHERE id IN ($keep, $drop) AND deleted_at IS NULL FOR UPDATE`,
        );
        if (found.length !== 2) {
          throw new NotFoundException('אחד אנשי הקשר לא נמצא');
        }
        await run(
          `UPDATE customer_contacts k SET
             phone = COALESCE(NULLIF(k.phone, ''), d.phone),
             email = COALESCE(NULLIF(k.email, ''), d.email),
             role = COALESCE(NULLIF(k.role, ''), d.role),
             updated_at = now()
            FROM customer_contacts d WHERE k.id = $keep AND d.id = $drop`,
        );
        // the kept contact inherits "primary" where the duplicate was the primary of a project both are linked to
        await run(
          `UPDATE project_contact_links k SET is_primary = true, updated_at = now()
            FROM project_contact_links d
           WHERE k.contact_id = $keep AND d.contact_id = $drop
             AND k.project_id = d.project_id AND d.is_primary AND NOT k.is_primary`,
        );
        await run(
          `DELETE FROM project_contact_links d USING project_contact_links k
            WHERE d.contact_id = $drop AND k.contact_id = $keep AND k.project_id = d.project_id`,
        );
        const projectLinks = await count(
          `UPDATE project_contact_links SET contact_id = $keep, updated_at = now() WHERE contact_id = $drop`,
        );
        const quotationEmails = await count(
          `UPDATE quotation_execution_emails SET architect_contact_id = $keep WHERE architect_contact_id = $drop`,
        );
        await run(
          `UPDATE customers SET primary_contact_id = $keep, updated_at = now() WHERE primary_contact_id = $drop`,
        );
        await run(
          `UPDATE customer_contacts SET deleted_at = now(), updated_at = now() WHERE id = $drop`,
        );

        return { projectLinks, quotationEmails };
      })
      .catch((error: unknown) => {
        if (
          error instanceof Error &&
          error.name === 'SequelizeUniqueConstraintError'
        ) {
          throw new ConflictException(
            'אי אפשר לאחד: פרטי איש הקשר המאוחד זהים לאיש קשר אחר קיים',
          );
        }
        throw error;
      });
  }
}
