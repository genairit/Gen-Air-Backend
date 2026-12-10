import {
  CatalogueQueryDto,
  CatalogueUpdateDto,
} from './dto/catalogue-query.dto';

import {
  CURSOR_ORDER,
  toCursorPage,
  buildCursorWhere,
} from '@Utilities/cursor-pagination.utility';

import {
  DIRECTORY_SYSTEM,
  DIRECTORY_CATEGORY,
} from './constants/catalogue-directory.constant';

import {
  SYSTEM_TYPE,
  CATALOGUE_STATUS,
  CATALOGUE_PREFERENCE,
} from '@Modules/quotation/constants/quotation.constant';

import { QueryTypes } from 'sequelize';
import { Injectable } from '@nestjs/common';
import { toContainsPattern } from '@Utilities/query.utility';
import { CatalogueItem } from './entities/catalogue-item.entity';
import { fn, col, Op, where, literal, Transaction } from 'sequelize';
import type { ICursorPage } from '@Interfaces/cursor-page.interface';
import type { ICatalogueItem } from './interfaces/catalogue-item.interface';
import type { GetCatalogueMaintenanceDto } from './dto/get-catalogue-maintenance.dto';
import type { ICatalogueItemChange } from './interfaces/catalogue-item-change.interface';
import type { ICatalogueRankedSearchRequest } from './interfaces/catalogue-ranked-search-request.interface';

@Injectable()
export class CatalogueItemRepository {
  findById(
    id: string,
    transaction?: Transaction,
  ): Promise<CatalogueItem | null> {
    return CatalogueItem.findByPk(id, {
      transaction,
      lock: transaction?.LOCK.SHARE,
    });
  }
  findForUpdate(
    id: string,
    transaction: Transaction,
  ): Promise<CatalogueItem | null> {
    return CatalogueItem.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
  }
  findByIds(ids: string[], transaction: Transaction): Promise<CatalogueItem[]> {
    return CatalogueItem.findAll({
      where: { id: { [Op.in]: [...new Set(ids)] } },
      order: [['id', 'ASC']],
      transaction,
      lock: transaction.LOCK.SHARE,
    });
  }
  findActiveBySkus(
    skus: string[],
    transaction: Transaction,
  ): Promise<CatalogueItem[]> {
    return CatalogueItem.findAll({
      where: { sku: { [Op.in]: skus }, status: CATALOGUE_STATUS.ACTIVE },
      order: [['id', 'ASC']],
      transaction,
      lock: transaction.LOCK.SHARE,
    });
  }
  findActiveByPlanReferences(
    keys: string[],
    transaction: Transaction,
  ): Promise<CatalogueItem[]> {
    const keyFor = (field: string) =>
      fn('regexp_replace', fn('upper', col(field)), '[[:space:]-]+', '', 'g');
    return CatalogueItem.findAll({
      where: {
        status: CATALOGUE_STATUS.ACTIVE,
        [Op.or]: [
          where(keyFor('sku'), { [Op.in]: keys }),
          where(keyFor('description'), { [Op.in]: keys }),
        ],
      },
      order: [['id', 'ASC']],
      transaction,
      lock: transaction.LOCK.SHARE,
    });
  }
  search(query: CatalogueQueryDto, userId: string): Promise<CatalogueItem[]> {
    return this.rankedSearch({ query, userId, exactBrand: null });
  }
  recommended(
    query: CatalogueQueryDto,
    userId: string,
    transaction: Transaction,
  ): Promise<CatalogueItem[]> {
    return this.rankedSearch({
      query: { ...query, limit: 1 },
      userId,
      transaction,
      exactBrand: query.brand ?? null,
    });
  }
  private async rankedSearch(
    request: ICatalogueRankedSearchRequest,
  ): Promise<CatalogueItem[]> {
    const { query, userId, transaction, exactBrand } = request;
    const database = CatalogueItem.sequelize;
    if (!database) {
      throw new Error('Catalogue database unavailable');
    }
    const terms = (query.search ?? '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map(toContainsPattern);
    return database.query(
      `SELECT c.* FROM catalogue_items c LEFT JOIN catalogue_item_usage u ON u.catalogue_item_id=c.id AND u.user_id=$userId AND u.deleted_at IS NULL WHERE c.deleted_at IS NULL AND c.status=$active AND NOT c.not_for_sale AND ($brand::text IS NULL OR c.brand IN ($brand,'')) AND ($exactBrand::text IS NULL OR c.brand=$exactBrand) AND ($role::text IS NULL OR c.equipment_role=$role) AND ($types::jsonb IS NULL OR c.equipment_types @> $types::jsonb) AND ($system::text IS NULL OR $system=$general OR c.system_type IS NULL OR c.system_type=$system) AND ($capacity::integer IS NULL OR c.capacity_btu>0) AND NOT EXISTS(SELECT 1 FROM unnest($terms::text[]) AS term WHERE concat_ws(' ',c.sku,c.description) NOT ILIKE term) ORDER BY CASE WHEN $capacity::integer IS NULL THEN 0 ELSE abs(c.capacity_btu-$capacity::integer) END,COALESCE(u.selection_count,0) DESC,(c.preference=$used) DESC,c.sku,c.id LIMIT $limit`,
      {
        model: CatalogueItem,
        mapToModel: true,
        transaction,
        bind: {
          userId,
          exactBrand,
          active: CATALOGUE_STATUS.ACTIVE,
          brand: query.brand ?? null,
          role: query.equipmentRole ?? null,
          types: query.equipmentType
            ? JSON.stringify([query.equipmentType])
            : null,
          system: query.systemType ?? null,
          general: SYSTEM_TYPE.GENERAL,
          capacity: query.capacityBtu ?? null,
          terms,
          used: CATALOGUE_PREFERENCE.USED,
          limit: query.limit ?? 20,
        },
      },
    );
  }
  async directoryBrands(activeOnly: boolean): Promise<string[]> {
    const brands = await CatalogueItem.findAll({
      attributes: [[fn('DISTINCT', col('brand')), 'brand']],
      where: {
        status: activeOnly
          ? CATALOGUE_STATUS.ACTIVE
          : { [Op.ne]: CATALOGUE_STATUS.ARCHIVED },
        brand: { [Op.ne]: '' },
      },
    });
    return brands
      .map((item) => item.brand)
      .sort((left, right) => left.localeCompare(right, 'he'));
  }
  async listForMaintenance(
    query: GetCatalogueMaintenanceDto,
    activeOnly = false,
  ): Promise<ICursorPage<CatalogueItem>> {
    const search = query.search?.trim() ?? '';
    const pattern = toContainsPattern(search);
    const capacity = /^\d+$|^\d{1,3}(,\d{3})+$/.test(search)
      ? Number(search.replaceAll(',', ''))
      : 0;
    const rows = await CatalogueItem.findAll({
      attributes: {
        include: [
          [literal(DIRECTORY_CATEGORY), 'directoryCategory'],
          [literal(DIRECTORY_SYSTEM), 'directorySystem'],
        ],
      },
      where: {
        [Op.and]: [
          ...buildCursorWhere(query.batchCursor),
          ...(query.category
            ? [where(literal(DIRECTORY_CATEGORY), query.category)]
            : []),
          ...(query.system
            ? [where(literal(DIRECTORY_SYSTEM), query.system)]
            : []),
          ...(query.brand ? [{ brand: query.brand }] : []),
          ...(activeOnly ? [{ status: CATALOGUE_STATUS.ACTIVE }] : []),
          ...(query.excludeArchived === 'true'
            ? [{ status: { [Op.ne]: CATALOGUE_STATUS.ARCHIVED } }]
            : []),
          ...(query.pricedOnly === 'true' ? [{ price: { [Op.gt]: 0 } }] : []),
          ...(search
            ? [
                {
                  [Op.or]: [
                    { sku: { [Op.iLike]: pattern } },
                    { description: { [Op.iLike]: pattern } },
                    ...(capacity > 0 && capacity <= 100000000
                      ? [{ capacityBtu: capacity }]
                      : []),
                  ],
                },
              ]
            : []),
        ],
      },
      order: CURSOR_ORDER,
      limit: (query.batchSize ?? 20) + 1,
    });
    return toCursorPage(rows, query.batchSize ?? 20);
  }
  create(
    item: Omit<ICatalogueItem, 'createdAt' | 'updatedAt' | 'deletedAt'>,
    transaction: Transaction,
  ): Promise<CatalogueItem> {
    return CatalogueItem.create(item, { transaction });
  }
  async update(
    id: string,
    changes: CatalogueUpdateDto,
    transaction: Transaction,
  ): Promise<void> {
    await CatalogueItem.update(changes, { where: { id }, transaction });
  }
  async addChange(
    entry: {
      itemId: string;
      sku: string;
      actorId: string | null;
      action: 'create' | 'update';
      changes: Record<string, unknown>;
    },
    transaction: Transaction,
  ): Promise<void> {
    await CatalogueItem.sequelize?.query(
      `INSERT INTO catalogue_item_changes (catalogue_item_id, sku, actor_id, action, changes)
       VALUES ($itemId, $sku, $actorId, $action, $changes::jsonb)`,
      {
        transaction,
        type: QueryTypes.INSERT,
        bind: { ...entry, changes: JSON.stringify(entry.changes) },
      },
    );
  }
  async listChanges(limit: number): Promise<ICatalogueItemChange[]> {
    return (
      (await CatalogueItem.sequelize?.query<ICatalogueItemChange>(
        `SELECT change.id, change.sku, change.action, change.changes,
                NULLIF(trim(concat(actor.first_name, ' ', actor.last_name)), '') AS "actorName",
                change.created_at AS "createdAt"
           FROM catalogue_item_changes change LEFT JOIN users actor ON actor.id = change.actor_id
          ORDER BY change.created_at DESC LIMIT $limit`,
        { type: QueryTypes.SELECT, bind: { limit } },
      )) ?? []
    );
  }
  async hasActiveSku(
    sku: string,
    id: string | null,
    transaction: Transaction,
  ): Promise<boolean> {
    return (
      (await CatalogueItem.count({
        where: {
          sku,
          status: CATALOGUE_STATUS.ACTIVE,
          ...(id ? { id: { [Op.ne]: id } } : {}),
        },
        transaction,
      })) > 0
    );
  }
}
