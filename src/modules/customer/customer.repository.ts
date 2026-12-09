import {
  ICustomerFilter,
  ICustomerListCounts,
  ICustomerSyncStatusCount,
  TCustomerUpdateAttributes,
  TCustomerCreationAttributes,
} from './interfaces/customer.interface';

import {
  CURSOR_ORDER,
  toCursorPage,
  buildCursorWhere,
} from '@Utilities/cursor-pagination.utility';

import { QueryTypes } from 'sequelize';
import { Inject, Injectable } from '@nestjs/common';
import { Customer } from './entities/customer.entity';
import { User } from '@Modules/user/entities/user.entity';
import { ProviderNames } from '@Providers/database/provider-names';
import { Op, literal, Sequelize, Transaction, WhereOptions } from 'sequelize';
import { ICursorPage, ICursorBatch } from '@Interfaces/cursor-page.interface';
import { toContainsPattern, whereWhenPresent } from '@Utilities/query.utility';
import { isPrioritySyncStatus } from './utilities/priority-sync-status.utility';
import { CustomerContact } from '@Modules/customer-contact/entities/customer-contact.entity';

export interface IDuplicateRow {
  id: string;
  name: string;
  byName: boolean;
  byTaxId: boolean;
  byPhone: boolean;
  byEmail: boolean;
  taxId: string | null;
  phone: string | null;
  email: string | null;
}

@Injectable()
export class CustomerRepository {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  findById(id: string, transaction?: Transaction): Promise<Customer | null> {
    return Customer.findByPk(id, {
      transaction,
      include: [
        { model: User, paranoid: false },
        { model: CustomerContact, as: 'primaryContact' },
      ],
    });
  }

  /**
   * Live customers that look like the probe: same tax ID, phone or email (the customer's own
   * details or its primary contact's), or the same normalised name.
   */
  async findDuplicates(
    probe: { name: string; phone: string; email: string; taxId: string },
    excludeId: string | null,
  ): Promise<IDuplicateRow[]> {
    const digits = (column: string) =>
      `regexp_replace(COALESCE(${column}, ''), '\\D', '', 'g')`;
    const rows = await this.sequelize.query<IDuplicateRow>(
      `SELECT c.id, c.name, c.tax_id AS "taxId",
              COALESCE(pc.phone, c.phone) AS phone, COALESCE(pc.email, c.email) AS email,
              ($taxId <> '' AND ${digits('c.tax_id')} = $taxId) AS "byTaxId",
              ($phone <> '' AND (${digits('pc.phone')} = $phone OR ${digits('c.phone')} = $phone)) AS "byPhone",
              ($email <> '' AND (lower(COALESCE(pc.email, '')) = $email
                                 OR lower(COALESCE(c.email, '')) = $email)) AS "byEmail",
              ($name <> '' AND regexp_replace(
                 regexp_replace(lower(c.name), '["''״׳]', '', 'g'), '\\s+', ' ', 'g') = $name) AS "byName"
         FROM customers c
         LEFT JOIN customer_contacts pc ON pc.id = c.primary_contact_id AND pc.deleted_at IS NULL
        WHERE c.deleted_at IS NULL AND ($excludeId::uuid IS NULL OR c.id <> $excludeId::uuid)`,
      { type: QueryTypes.SELECT, bind: { ...probe, excludeId } },
    );

    return rows
      .filter((row) => row.byTaxId || row.byPhone || row.byEmail || row.byName)
      .slice(0, 20);
  }

  findByTaxId(
    taxId: string,
    transaction?: Transaction,
  ): Promise<Customer | null> {
    return Customer.findOne({
      where: { taxId },
      include: [{ model: CustomerContact, as: 'primaryContact' }],
      transaction,
      lock: transaction
        ? { level: transaction.LOCK.UPDATE, of: Customer }
        : false,
    });
  }

  async findByFilter(
    filter: ICustomerFilter,
    batch: ICursorBatch,
  ): Promise<ICursorPage<Customer>> {
    const rows = await Customer.findAll({
      bind: { customerContactSearch: toContainsPattern(filter.search ?? '') },
      include: [{ model: CustomerContact, as: 'primaryContact' }],
      where: {
        [Op.and]: [
          ...this.buildFilterWhere(filter),
          ...buildCursorWhere(batch.batchCursor),
        ],
      },
      order: CURSOR_ORDER,
      limit: batch.batchSize + 1,
    });

    return toCursorPage(rows, batch.batchSize);
  }

  /** Live projects and open quotations (draft, in review or approved) per customer of one list page. */
  async countsFor(customerIds: string[]): Promise<ICustomerListCounts[]> {
    if (customerIds.length === 0) {
      return [];
    }

    return this.sequelize.query<ICustomerListCounts>(
      `SELECT c.id AS "customerId",
              (SELECT count(*)::int FROM projects p
                WHERE p.customer_id = c.id AND p.deleted_at IS NULL) AS "projectCount",
              (SELECT count(*)::int FROM quotations q
                WHERE q.customer_id = c.id AND q.deleted_at IS NULL
                  AND q.status IN ('draft', 'review', 'approved')) AS "openQuotationCount"
         FROM customers c
        WHERE c.id IN (:customerIds)`,
      { type: QueryTypes.SELECT, replacements: { customerIds } },
    );
  }

  async countBySyncStatus(): Promise<ICustomerSyncStatusCount[]> {
    const groupedCounts = await Customer.count({
      group: ['prioritySyncStatus'],
    });

    return groupedCounts.flatMap(({ prioritySyncStatus, count }) =>
      isPrioritySyncStatus(prioritySyncStatus)
        ? [{ prioritySyncStatus, count }]
        : [],
    );
  }

  create(
    attributes: TCustomerCreationAttributes,
    transaction?: Transaction,
  ): Promise<Customer> {
    return Customer.create(attributes, { transaction });
  }

  async update(
    id: string,
    attributes: TCustomerUpdateAttributes,
    transaction?: Transaction,
  ): Promise<boolean> {
    const [updatedCount] = await Customer.update(attributes, {
      where: { id },
      transaction,
    });

    return updatedCount > 0;
  }

  async softDelete(id: string, transaction?: Transaction): Promise<boolean> {
    const deletedCount = await Customer.destroy({ where: { id }, transaction });

    return deletedCount > 0;
  }

  private buildFilterWhere(filter: ICustomerFilter): WhereOptions<Customer>[] {
    return [
      ...whereWhenPresent(filter.prioritySyncStatus, (prioritySyncStatus) => ({
        prioritySyncStatus,
      })),
      ...whereWhenPresent(filter.clientKind, (clientKind) => ({ clientKind })),
      ...whereWhenPresent(filter.search, (search) =>
        this.buildSearchWhere(search),
      ),
    ];
  }

  private buildSearchWhere(search: string): WhereOptions<Customer> {
    const pattern = toContainsPattern(search);

    return {
      [Op.or]: [
        { name: { [Op.iLike]: pattern } },
        { taxId: { [Op.iLike]: pattern } },
        this.buildContactSearchWhere(),
        { priorityId: { [Op.iLike]: pattern } },
      ],
    };
  }

  private buildContactSearchWhere() {
    const queryInterface = this.sequelize.getQueryInterface();
    const contactTable = CustomerContact.getTableName();
    const identifiers =
      typeof contactTable === 'string'
        ? [contactTable]
        : [contactTable.schema, contactTable.tableName];
    const table = identifiers
      .map((identifier) => queryInterface.quoteIdentifier(identifier))
      .join('.');
    return literal(`EXISTS (
      SELECT 1 FROM ${table} AS "searchContact"
      WHERE "searchContact"."id" = "Customer"."primary_contact_id"
        AND "searchContact"."deleted_at" IS NULL
        AND (
          "searchContact"."name" ILIKE $customerContactSearch
          OR "searchContact"."phone" ILIKE $customerContactSearch
          OR "searchContact"."email" ILIKE $customerContactSearch
        )
    )`);
  }
}
