import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { QueryTypes } from 'sequelize';
import { TIME_UNITS } from '@Constants/time.constant';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { CataloguePriceChangeService } from './catalogue-price-change.service';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('catalogue bulk price change on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const user = {
    id: randomUUID(),
    permissions: [],
  } as unknown as IAuthorizedUser;
  const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const price = async (id: string): Promise<number> => {
    const rows = (await postgres
      .database()
      .query(
        `SELECT price::float AS price FROM catalogue_items WHERE id = '${id}'`,
        {
          type: 'SELECT' as QueryTypes.SELECT,
        },
      )) as unknown as Array<{ price: number }>;

    return rows[0].price;
  };

  beforeAll(async () => {
    await postgres.start();
    const db = postgres.database();
    await db.query(
      `CREATE TABLE users (id uuid PRIMARY KEY, first_name text, last_name text)`,
    );
    await db.query(`CREATE TABLE catalogue_items (id uuid PRIMARY KEY, sku text, description text,
      price numeric(16,4), brand text, equipment_role text, system_type text, status text,
      updated_at timestamptz, deleted_at timestamptz)`);
    await db.query(`INSERT INTO users VALUES ('${user.id}', 'דנה', 'כהן')`);
    await db.query(`INSERT INTO catalogue_items (id, sku, description, price, brand, equipment_role, system_type, status) VALUES
      ('${ids[0]}', 'LG-1', 'מעבה LG', 1000, 'LG', 'outdoor', 'VRF', 'active'),
      ('${ids[1]}', 'LG-2', 'מאייד LG קסטה', 333.33, 'LG', 'indoor', 'VRF', 'active'),
      ('${ids[2]}', 'HI-1', 'מעבה Hisense', 2000, 'הייסנס', 'outdoor', 'VRF', 'active'),
      ('${ids[3]}', 'LG-3', 'מעבה LG ישן', 500, 'LG', 'outdoor', 'VRF', 'archived')`);
    await db.query(
      readFileSync(
        join(
          __dirname,
          '../../../migrations/20261210120000_catalogue_price_changes.sql',
        ),
        'utf8',
      ),
    );
  });

  afterAll(() => postgres.stop());

  it('refuses a change without a filter and previews examples', async () => {
    const service = new CataloguePriceChangeService(postgres.database());
    await expect(
      service.preview({ percent: 5, rounding: 'none' }),
    ).rejects.toThrow('סינון');
    const preview = await service.preview({
      brand: 'LG',
      percent: 10,
      rounding: 'shekel',
    });
    expect(preview.count).toBe(2);
    expect(preview.examples).toEqual([
      { sku: 'LG-1', from: 1000, to: 1100 },
      { sku: 'LG-2', from: 333.33, to: 367 },
    ]);
    expect(await price(ids[0])).toBe(1000);
  });

  it('applies to active priced items only, logs, and undoes the latest change', async () => {
    const service = new CataloguePriceChangeService(postgres.database());
    const log = await service.apply(
      { brand: 'LG', percent: 10, rounding: 'shekel' },
      user,
    );
    expect(await price(ids[0])).toBe(1100);
    expect(await price(ids[1])).toBe(367);
    expect(await price(ids[2])).toBe(2000);
    expect(await price(ids[3])).toBe(500);
    expect(log[0]).toMatchObject({
      itemCount: 2,
      canUndo: true,
      actorName: 'דנה כהן',
    });

    await postgres
      .database()
      .query(`UPDATE catalogue_items SET price = 1234 WHERE id = '${ids[1]}'`);
    const second = await service.apply(
      { brand: 'הייסנס', percent: -50, rounding: 'ten' },
      user,
    );
    expect(await price(ids[2])).toBe(1000);
    expect(second.map((entry) => entry.canUndo)).toEqual([true, false]);
    await expect(service.undo(second[1].id, user)).rejects.toThrow(
      'רק את השינוי האחרון',
    );

    const undone = await service.undo(second[0].id, user);
    expect(await price(ids[2])).toBe(2000);
    expect(undone[0].undoneAt).not.toBeNull();
    await expect(service.undo(second[0].id, user)).rejects.toThrow('כבר בוטל');

    const first = await service.undo(second[1].id, user);
    expect(await price(ids[0])).toBe(1000);
    expect(await price(ids[1])).toBe(1234);
    expect(first.every((entry) => !entry.canUndo)).toBe(true);
  });
});
