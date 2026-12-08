import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { TIME_UNITS } from '@Constants/time.constant';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('credit lines migration on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const run = (statement: string) => postgres.database().query(statement);
  const insertItem = (sku: string, price: string) =>
    run(
      `INSERT INTO public.quotation_items (sku, quoted_price) VALUES ('${sku}', ${price})`,
    );

  beforeAll(async () => {
    await postgres.start();
    await run(`CREATE TABLE public.catalogue_items (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sku varchar(200) NOT NULL, description varchar(1000) NOT NULL,
      unit varchar(40) NOT NULL, price numeric(16,4) NOT NULL, capacity_btu integer, brand varchar(100) NOT NULL,
      system_type varchar(10), equipment_role varchar(30) NOT NULL, equipment_types jsonb NOT NULL,
      status varchar(20) NOT NULL, preference varchar(20) NOT NULL, includes_remote boolean NOT NULL,
      includes_thermostat boolean NOT NULL, deleted_at timestamptz)`);
    await run(
      `CREATE TABLE public.quotation_items (sku varchar(200), quoted_price numeric(16,4))`,
    );
    await run(`ALTER TABLE public.quotation_items ADD CONSTRAINT chk_item_price
      CHECK(quoted_price>=0 AND quoted_price<'Infinity'::numeric)`);
    const sql = readFileSync(
      join(
        process.cwd(),
        'migrations/20261209110000_quotation_credit_lines.sql',
      ),
      'utf8',
    );
    // run each statement on its own, the fixture does not take a multi-statement script
    for (const statement of sql
      .split(/;\s*\n/)
      .map((part) => part.replace(/^--.*$/gm, '').trim())
      .filter((part) => part && !/^(BEGIN|COMMIT)$/i.test(part))) {
      await run(statement);
    }
  });

  afterAll(() => postgres.stop());

  it('allows a negative price only for the REFUND sku', async () => {
    await expect(insertItem('REFUND', '-1500')).resolves.toBeDefined();
    await expect(insertItem('OTHER', '-1')).rejects.toThrow();
    await expect(insertItem('OTHER', '10')).resolves.toBeDefined();
  });

  it('seeds the REFUND catalogue item once', async () => {
    const [rows] = await run(
      `SELECT count(*)::int AS n FROM public.catalogue_items WHERE sku='REFUND'`,
    );
    expect(rows).toEqual([{ n: 1 }]);
  });
});
