import {
  Inject,
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import {
  roundPrice,
  ROUNDING_LABELS,
  PRICE_CHANGE_LIMITS,
} from './catalogue-price-change.constant';

import {
  DIRECTORY_SYSTEM,
  DIRECTORY_CATEGORY,
} from '@Modules/catalogue-item/constants/catalogue-directory.constant';

import { QueryTypes } from 'sequelize';
import type { Transaction } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { toContainsPattern } from '@Utilities/query.utility';
import { ProviderNames } from '@Providers/database/provider-names';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import type { CataloguePriceChangeDto } from './dto/catalogue-price-change.dto';

interface IMatchedItem {
  id: string;
  sku: string;
  price: number;
}

export interface IPriceChangePreview {
  count: number;
  summary: string;
  examples: Array<{ sku: string; from: number; to: number }>;
}

export interface IPriceChangeRecord {
  id: string;
  summary: string;
  percent: number;
  canUndo: boolean;
  itemCount: number;
  createdAt: string;
  undoneAt: string | null;
  actorName: string | null;
}

interface IChangeRow {
  id: string;
  summary: string;
  percent: number;
  createdAt: Date;
  itemCount: number;
  undoneAt: Date | null;
  actorName: string | null;
}

const NOT_PRICED = 0;

/** Bulk percent price change over a catalogue filter, kept in a log so the latest one can be undone. */
@Injectable()
export class CataloguePriceChangeService {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  async preview(input: CataloguePriceChangeDto): Promise<IPriceChangePreview> {
    const items = await this.match(input);

    return {
      count: items.length,
      summary: this.summary(input, items.length),
      examples: items.slice(0, PRICE_CHANGE_LIMITS.EXAMPLES).map((item) => ({
        sku: item.sku,
        from: item.price,
        to: this.next(item.price, input),
      })),
    };
  }

  async apply(
    input: CataloguePriceChangeDto,
    user: IAuthorizedUser,
  ): Promise<IPriceChangeRecord[]> {
    await this.sequelize.transaction(async (transaction) => {
      const items = await this.match(input, transaction, true);
      const previous: Record<string, number> = {};
      const updated: Record<string, number> = {};
      items.forEach((item) => {
        previous[item.id] = item.price;
        updated[item.id] = this.next(item.price, input);
      });
      await this.sequelize.query(
        `UPDATE catalogue_items AS item SET price = changed.price, updated_at = now()
           FROM (SELECT key AS id, value::numeric AS price FROM jsonb_each_text($prices::jsonb)) AS changed
          WHERE item.id = changed.id::uuid`,
        {
          transaction,
          type: QueryTypes.UPDATE,
          bind: { prices: JSON.stringify(updated) },
        },
      );
      await this.sequelize.query(
        `INSERT INTO catalogue_price_changes
           (actor_id, percent, rounding, filters, summary, item_count, previous_prices, new_prices)
         VALUES ($actor, $percent, $rounding, $filters::jsonb, $summary, $count, $previous::jsonb, $updated::jsonb)`,
        {
          transaction,
          type: QueryTypes.INSERT,
          bind: {
            actor: user.id,
            percent: input.percent,
            rounding: input.rounding,
            filters: JSON.stringify(this.filters(input)),
            summary: this.summary(input, items.length),
            count: items.length,
            previous: JSON.stringify(previous),
            updated: JSON.stringify(updated),
          },
        },
      );
    });

    return this.log();
  }

  async undo(id: string, user: IAuthorizedUser): Promise<IPriceChangeRecord[]> {
    await this.sequelize.transaction(async (transaction) => {
      const [change] = await this.sequelize.query<{
        id: string;
        undoneAt: Date | null;
        previous: Record<string, number>;
        updated: Record<string, number>;
        isLatest: boolean;
      }>(
        `SELECT id, undone_at AS "undoneAt", previous_prices AS previous, new_prices AS updated,
                NOT EXISTS (SELECT 1 FROM catalogue_price_changes later
                             WHERE later.undone_at IS NULL AND later.created_at > change.created_at) AS "isLatest"
           FROM catalogue_price_changes change WHERE id = $id FOR UPDATE`,
        { transaction, type: QueryTypes.SELECT, bind: { id } },
      );
      if (!change) {
        throw new NotFoundException('השינוי לא נמצא');
      }
      if (change.undoneAt) {
        throw new ConflictException('השינוי כבר בוטל');
      }
      if (!change.isLatest) {
        throw new ConflictException('אפשר לבטל רק את השינוי האחרון');
      }
      await this.sequelize.query(
        `UPDATE catalogue_items AS item SET price = old.price, updated_at = now()
           FROM (SELECT key AS id, value::numeric AS price FROM jsonb_each_text($previous::jsonb)) AS old
           JOIN (SELECT key AS id, value::numeric AS price FROM jsonb_each_text($updated::jsonb)) AS recorded
             ON recorded.id = old.id
          WHERE item.id = old.id::uuid AND item.price = recorded.price`,
        {
          transaction,
          type: QueryTypes.UPDATE,
          bind: {
            previous: JSON.stringify(change.previous),
            updated: JSON.stringify(change.updated),
          },
        },
      );
      await this.sequelize.query(
        `UPDATE catalogue_price_changes SET undone_at = now(), undone_by_id = $user WHERE id = $id`,
        { transaction, type: QueryTypes.UPDATE, bind: { id, user: user.id } },
      );
    });

    return this.log();
  }

  async log(): Promise<IPriceChangeRecord[]> {
    const rows = await this.sequelize.query<IChangeRow>(
      `SELECT change.id, change.summary, change.percent::float AS percent, change.item_count AS "itemCount",
              NULLIF(trim(concat(actor.first_name, ' ', actor.last_name)), '') AS "actorName",
              change.created_at AS "createdAt", change.undone_at AS "undoneAt"
         FROM catalogue_price_changes change LEFT JOIN users actor ON actor.id = change.actor_id
        ORDER BY change.created_at DESC LIMIT $limit`,
      {
        type: QueryTypes.SELECT,
        bind: { limit: PRICE_CHANGE_LIMITS.LOG_SIZE },
      },
    );
    const latest = rows.find((row) => !row.undoneAt)?.id ?? null;

    return rows.map((row) => ({
      id: row.id,
      summary: row.summary,
      percent: row.percent,
      itemCount: row.itemCount,
      actorName: row.actorName,
      createdAt: new Date(row.createdAt).toISOString(),
      undoneAt: row.undoneAt ? new Date(row.undoneAt).toISOString() : null,
      canUndo: row.id === latest,
    }));
  }

  private next(price: number, input: CataloguePriceChangeDto): number {
    return roundPrice(price * (1 + input.percent / 100), input.rounding);
  }

  private filters(input: CataloguePriceChangeDto) {
    return {
      brand: input.brand ?? null,
      category: input.category ?? null,
      system: input.system ?? null,
      search: input.search?.trim() || null,
    };
  }

  private summary(input: CataloguePriceChangeDto, count: number): string {
    const filters = this.filters(input);
    const what = [
      filters.brand && `חברה: ${filters.brand}`,
      filters.category && `קטגוריה: ${filters.category}`,
      filters.system && `מערכת: ${filters.system}`,
      filters.search && `חיפוש: "${filters.search}"`,
    ]
      .filter(Boolean)
      .join(' · ');
    const sign = input.percent > 0 ? '+' : '';

    return `שינוי מחירים ${sign}${input.percent}% (${ROUNDING_LABELS[input.rounding]}) · ${what} · ${count} פריטים`.slice(
      0,
      PRICE_CHANGE_LIMITS.SUMMARY_LENGTH,
    );
  }

  /** Priced, active items of the filter; a change over the whole catalogue is refused on purpose. */
  private async match(
    input: CataloguePriceChangeDto,
    transaction?: Transaction,
    lock = false,
  ): Promise<IMatchedItem[]> {
    const filters = this.filters(input);
    if (
      !filters.brand &&
      !filters.category &&
      !filters.system &&
      !filters.search
    ) {
      throw new BadRequestException(
        'יש לבחור סינון (חברה, קטגוריה, מערכת או חיפוש). שינוי לכל הקטלוג לא מתבצע',
      );
    }
    if (!input.percent) {
      throw new BadRequestException('אחוז לא תקין');
    }
    const items = await this.sequelize.query<IMatchedItem>(
      `SELECT id, sku, price::float AS price FROM catalogue_items
        WHERE deleted_at IS NULL AND status = 'active' AND price > ${NOT_PRICED}
          AND ($brand::text IS NULL OR brand = $brand)
          AND ($category::text IS NULL OR (${DIRECTORY_CATEGORY}) = $category)
          AND ($system::text IS NULL OR (${DIRECTORY_SYSTEM}) = $system)
          AND ($pattern::text IS NULL OR sku ILIKE $pattern OR description ILIKE $pattern)
        ORDER BY sku ${lock ? 'FOR UPDATE' : ''}`,
      {
        transaction,
        type: QueryTypes.SELECT,
        bind: {
          brand: filters.brand,
          category: filters.category,
          system: filters.system,
          pattern: filters.search ? toContainsPattern(filters.search) : null,
        },
      },
    );
    if (!items.length) {
      throw new BadRequestException('אין פריטים עם מחיר בסינון הזה');
    }

    return items;
  }
}
