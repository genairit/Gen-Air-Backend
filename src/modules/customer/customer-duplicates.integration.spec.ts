import { randomUUID } from 'node:crypto';
import { TIME_UNITS } from '@Constants/time.constant';
import { CustomerRepository } from './customer.repository';
import { duplicateProbe } from './utilities/customer-duplicate.utility';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('customer duplicates on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const ids = { shalom: randomUUID(), cohen: randomUUID(), gone: randomUUID() };
  const contact = randomUUID();
  const run = async (statement: string, bind?: Record<string, unknown>) => {
    await postgres
      .database()
      .query(statement, bind ? { bind: bind as never } : undefined);
  };
  const find = (
    input: Parameters<typeof duplicateProbe>[0],
    exclude?: string,
  ) =>
    new CustomerRepository(postgres.database()).findDuplicates(
      duplicateProbe(input),
      exclude ?? null,
    );

  beforeAll(async () => {
    await postgres.start();
    await run(
      `CREATE TABLE customer_contacts (id uuid PRIMARY KEY, phone text, email text, deleted_at timestamptz)`,
    );
    await run(`CREATE TABLE customers (id uuid PRIMARY KEY, name text, tax_id text, phone text, email text,
      primary_contact_id uuid, deleted_at timestamptz)`);
    await run(
      `INSERT INTO customer_contacts VALUES ($c, '050-123-4567', 'Dana@Example.com', NULL)`,
      { c: contact },
    );
    await run(
      `INSERT INTO customers VALUES
        ($s, 'שלום  בע"מ', '514-000-111', NULL, NULL, $c, NULL),
        ($k, 'כהן', NULL, '03-9999999', 'cohen@example.com', NULL, NULL),
        ($g, 'שלום בעמ', '514000111', NULL, NULL, NULL, now())`,
      { s: ids.shalom, k: ids.cohen, g: ids.gone, c: contact },
    );
  });
  afterAll(() => postgres.stop());

  test('matches the tax id by digits only', async () => {
    const rows = await find({ taxId: '514000111' });
    expect(rows.map((row) => [row.id, row.byTaxId])).toEqual([
      [ids.shalom, true],
    ]);
  });

  test('matches phone and email on the primary contact, ignoring formatting and case', async () => {
    const rows = await find({ phone: '0501234567', email: 'dana@example.COM' });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: ids.shalom,
      byPhone: true,
      byEmail: true,
    });
  });

  test('matches the customer own phone and email', async () => {
    const rows = await find({ phone: '039999999', email: 'COHEN@example.com' });
    expect(rows[0]).toMatchObject({
      id: ids.cohen,
      byPhone: true,
      byEmail: true,
    });
  });

  test('matches names ignoring spacing and quote marks, and skips deleted customers', async () => {
    const rows = await find({ name: 'שלום בעמ' });
    expect(rows.map((row) => row.id)).toEqual([ids.shalom]);
    expect(rows[0].byName).toBe(true);
  });

  test('never matches the customer being edited, and short phones are ignored', async () => {
    expect(await find({ taxId: '514000111' }, ids.shalom)).toEqual([]);
    expect(await find({ phone: '12345' })).toEqual([]);
  });
});
