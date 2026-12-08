import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { TIME_UNITS } from '@Constants/time.constant';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('stock_items migration on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);

  beforeAll(async () => {
    await postgres.start();
    await postgres
      .database()
      .query('CREATE ROLE anon; CREATE ROLE authenticated;');
  });

  afterAll(() => postgres.stop());

  it('applies and keeps item codes unique', async () => {
    const sql = await readFile(
      join(process.cwd(), 'migrations', '20261208100000_stock_items.sql'),
      'utf8',
    );
    const database = postgres.database();
    await database.query(sql);
    await database.query("INSERT INTO stock_items (code) VALUES ('PIPE-12')");

    await expect(
      database.query("INSERT INTO stock_items (code) VALUES ('PIPE-12')"),
    ).rejects.toThrow();
  });
});
