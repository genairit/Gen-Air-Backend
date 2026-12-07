import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { TIME_UNITS } from '@Constants/time.constant';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(2 * TIME_UNITS.MINUTE_MS);

const MILESTONES_MIGRATION_PATH = join(
  process.cwd(),
  'migrations',
  '20261207120000_project_payment_milestones.sql',
);
const MIGRATION_PATH = join(
  process.cwd(),
  'migrations',
  '20261206180000_developer_order_and_billing.sql',
);
const BUILDING_ID = '00000000-0000-4000-8000-0000000000b1';
const APARTMENT_ID = '00000000-0000-4000-8000-0000000000a1';
const SUPABASE_BASELINE = `
  CREATE ROLE anon;
  CREATE ROLE authenticated;
  CREATE TYPE enum_projects_apartment_ownership AS ENUM ('landowner', 'buyer');
  CREATE TABLE public.projects (
    id uuid PRIMARY KEY,
    parent_project_id uuid REFERENCES public.projects(id),
    apartment_ownership enum_projects_apartment_ownership,
    CONSTRAINT chk_projects_apartment_ownership
      CHECK (apartment_ownership IS NULL OR apartment_ownership IN ('landowner', 'buyer'))
  );
  INSERT INTO public.projects (id) VALUES ('${BUILDING_ID}');
  INSERT INTO public.projects (id, parent_project_id) VALUES ('${APARTMENT_ID}', '${BUILDING_ID}');
`;

describe('developer order and billing migration on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const run = (sql: string) => postgres.database().query(sql);
  const insertOrder = (isMain: boolean, amount = '100') =>
    run(
      `INSERT INTO public.project_developer_orders (project_id, amount, is_main) VALUES ('${BUILDING_ID}', ${amount}, ${isMain})`,
    );

  beforeAll(async () => {
    await postgres.start();
    await run(SUPABASE_BASELINE);
    await run(await readFile(MIGRATION_PATH, 'utf8'));
    await run(await readFile(MILESTONES_MIGRATION_PATH, 'utf8'));
  });

  afterAll(async () => {
    await postgres.stop();
  });

  beforeEach(async () => {
    await run('DELETE FROM public.project_developer_orders');
  });

  it('allows several developer orders but only one main order per building', async () => {
    await insertOrder(true);
    await insertOrder(false, '25.50');

    await expect(insertOrder(true)).rejects.toMatchObject({
      name: 'SequelizeUniqueConstraintError',
    });
  });

  it('lets a new main order replace a soft deleted main order', async () => {
    await insertOrder(true);
    await run('UPDATE public.project_developer_orders SET deleted_at = now()');

    await expect(insertOrder(true)).resolves.toBeDefined();
  });

  it('rejects negative amounts and more than two decimals', async () => {
    await expect(insertOrder(false, '-1')).rejects.toThrow();
    await expect(insertOrder(false, '1.234')).rejects.toThrow();
  });

  it('keeps building fields on buildings and apartment fields on apartments', async () => {
    await expect(
      run(
        `UPDATE public.projects SET developer_profit_pct = 10 WHERE id = '${APARTMENT_ID}'`,
      ),
    ).rejects.toThrow(/chk_projects_developer_building_scope/);
    await expect(
      run(
        `UPDATE public.projects SET developer_agreed_price = 5 WHERE id = '${BUILDING_ID}'`,
      ),
    ).rejects.toThrow(/chk_projects_developer_apartment_scope/);
    await expect(
      run(
        `UPDATE public.projects SET developer_agreed_price = 48933, customer_building = 'A' WHERE id = '${APARTMENT_ID}'`,
      ),
    ).resolves.toBeDefined();
  });

  it('accepts renter as an apartment occupant type and rejects unknown values', async () => {
    await expect(
      run(
        `UPDATE public.projects SET apartment_ownership = 'renter' WHERE id = '${APARTMENT_ID}'`,
      ),
    ).resolves.toBeDefined();
    await expect(
      run(
        `UPDATE public.projects SET apartment_ownership = 'tenant' WHERE id = '${APARTMENT_ID}'`,
      ),
    ).rejects.toThrow();
  });

  it('stores a partial bill with its default status', async () => {
    await run(
      `INSERT INTO public.project_bills (project_id, details, submitted_amount) VALUES ('${BUILDING_ID}', 'חשבון חלקי 1', 249000)`,
    );
    const [rows] = await run('SELECT status FROM public.project_bills');

    expect(rows).toEqual([{ status: 'ממתין לאישור' }]);
  });

  it('keeps one stage per position of a building and percent between 0 and 100', async () => {
    const insert = (position: number, percent: string) =>
      run(
        `INSERT INTO public.project_payment_milestones (project_id, position, percent, label) VALUES ('${BUILDING_ID}', ${position}, ${percent}, 'מקדמה')`,
      );

    await insert(1, '10');
    await expect(insert(1, '20')).rejects.toMatchObject({
      name: 'SequelizeUniqueConstraintError',
    });
    await expect(insert(2, '101')).rejects.toThrow();
    await expect(insert(3, '12.345')).rejects.toThrow();
    await expect(insert(0, '10')).rejects.toThrow();
  });
});
