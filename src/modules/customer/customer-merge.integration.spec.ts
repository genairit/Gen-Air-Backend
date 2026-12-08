import { randomUUID } from 'node:crypto';
import { TIME_UNITS } from '@Constants/time.constant';
import { CustomerMergeService } from './customer-merge.service';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('customer merge on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const keep = randomUUID();
  const drop = randomUUID();
  const synced = randomUUID();
  const other = randomUUID();

  const run = async (statement: string, bind?: Record<string, string>) => {
    await postgres.database().query(statement, bind ? { bind } : undefined);
  };
  const rows = async (statement: string, bind?: Record<string, string>) =>
    (await postgres.database().query(statement, {
      bind,
      type: 'SELECT' as never,
    })) as unknown as Record<string, unknown>[];

  beforeAll(async () => {
    await postgres.start();
    await run(`CREATE TABLE customers (id uuid PRIMARY KEY, name text, tax_id varchar(9) UNIQUE, phone text,
      email text, contact_name text, address text NOT NULL DEFAULT '', priority_id text,
      updated_at timestamptz, deleted_at timestamptz)`);
    await run(`CREATE TABLE customer_contacts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid,
      name text, phone text, email text, role text, deleted_at timestamptz)`);
    await run(
      `CREATE UNIQUE INDEX uq ON customer_contacts (customer_id, name, coalesce(phone,''), coalesce(email,''), coalesce(role,'')) WHERE deleted_at IS NULL`,
    );
    await run(
      'CREATE TABLE projects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid)',
    );
    await run(
      'CREATE TABLE quotations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid)',
    );
    await run(
      'CREATE TABLE tasks (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid)',
    );
    await run(
      `INSERT INTO customers (id, name, tax_id, phone, address, priority_id) VALUES
      ($k, 'אלון', NULL, NULL, '', NULL), ($d, 'אלון בע״מ', '515772564', '050-1', 'חיפה', NULL),
      ($s, 'מסונכרן', NULL, NULL, 'x', 'P-1'), ($o, 'אחר', NULL, NULL, 'y', NULL)`,
      { k: keep, d: drop, s: synced, o: other },
    );
    await run(
      `INSERT INTO customer_contacts (customer_id, name, phone) VALUES
      ($k, 'דנה', '1'), ($d, 'דנה', '1'), ($d, 'רון', '2')`,
      { k: keep, d: drop },
    );
    await run('INSERT INTO projects (customer_id) VALUES ($d), ($d), ($k)', {
      k: keep,
      d: drop,
    });
    await run('INSERT INTO quotations (customer_id) VALUES ($d)', { d: drop });
    await run('INSERT INTO tasks (customer_id) VALUES ($d), ($o)', {
      d: drop,
      o: other,
    });
  });

  afterAll(() => postgres.stop());

  it('moves every link, fills the gaps and removes the duplicate', async () => {
    const service = new CustomerMergeService(postgres.database());
    const result = await service.merge(keep, drop);

    expect(result).toEqual({
      projects: 2,
      quotations: 1,
      tasks: 1,
      contacts: 1,
    });
    const [kept] = await rows(
      'SELECT tax_id, phone, address FROM customers WHERE id = $k',
      { k: keep },
    );
    expect(kept).toEqual({
      tax_id: '515772564',
      phone: '050-1',
      address: 'חיפה',
    });
    const [gone] = await rows(
      'SELECT deleted_at, tax_id FROM customers WHERE id = $d',
      { d: drop },
    );
    expect(gone.deleted_at).not.toBeNull();
    expect(gone.tax_id).toBeNull();
    const live = await rows(
      'SELECT name FROM customer_contacts WHERE customer_id = $k AND deleted_at IS NULL ORDER BY name',
      { k: keep },
    );
    expect(live.map((row) => row.name)).toEqual(['דנה', 'רון']);
  });

  it('refuses a duplicate that is synced to Priority, an unknown customer and a self merge', async () => {
    const service = new CustomerMergeService(postgres.database());
    await expect(service.merge(other, synced)).rejects.toThrow('Priority');
    await expect(service.merge(other, randomUUID())).rejects.toThrow('לא נמצא');
    await expect(service.merge(other, other)).rejects.toThrow('עצמו');
  });
});
