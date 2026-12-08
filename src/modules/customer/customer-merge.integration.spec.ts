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
    await run(`CREATE TABLE customers (id uuid PRIMARY KEY, name text, tax_id varchar(9), phone text,
      email text, contact_name text, address text NOT NULL DEFAULT '', priority_id text,
      updated_at timestamptz, deleted_at timestamptz)`);
    await run(
      'CREATE UNIQUE INDEX uq_customers_tax_id ON customers (tax_id) WHERE deleted_at IS NULL',
    );
    await run(`CREATE TABLE customer_contacts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid,
      name text, phone text, email text, role text, created_at timestamptz DEFAULT now(), deleted_at timestamptz)`);
    await run(
      `CREATE UNIQUE INDEX uq ON customer_contacts (customer_id, name, coalesce(phone,''), coalesce(email,''), coalesce(role,'')) WHERE deleted_at IS NULL`,
    );
    await run(
      'CREATE TABLE projects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid)',
    );
    await run(
      'CREATE TABLE quotations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid, project_id uuid)',
    );
    await run(
      'CREATE TABLE tasks (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid)',
    );
    await run(
      `CREATE TABLE project_contact_links (project_id uuid, contact_id uuid, updated_at timestamptz, PRIMARY KEY (project_id, contact_id))`,
    );
    await run(
      'CREATE TABLE quotation_execution_emails (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), architect_contact_id uuid)',
    );
    await run(
      `CREATE TABLE activity_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), entity_type text, entity_id uuid)`,
    );
    // mirrors protect_live_quotation_project: a project may not change customer away from its live quotation's
    await run(`CREATE FUNCTION guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF EXISTS (SELECT 1 FROM quotations q WHERE q.project_id = OLD.id AND q.customer_id IS DISTINCT FROM NEW.customer_id)
      THEN RAISE EXCEPTION 'live_quotation_project_context'; END IF; RETURN NEW; END $$`);
    await run(
      'CREATE TRIGGER guard BEFORE UPDATE OF customer_id ON projects FOR EACH ROW EXECUTE FUNCTION guard()',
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
    await run(
      'INSERT INTO quotations (customer_id, project_id) SELECT $d, id FROM projects WHERE customer_id = $d LIMIT 1',
      { d: drop },
    );
    await run(
      `INSERT INTO project_contact_links (project_id, contact_id)
        SELECT p.id, c.id FROM projects p, customer_contacts c WHERE p.customer_id = $d AND c.customer_id = $d
        UNION SELECT p.id, c.id FROM projects p, customer_contacts c WHERE p.customer_id = $k AND c.customer_id = $k`,
      { k: keep, d: drop },
    );
    await run(
      `INSERT INTO quotation_execution_emails (architect_contact_id) SELECT id FROM customer_contacts WHERE customer_id = $d AND name = 'דנה'`,
      { d: drop },
    );
    await run(
      `INSERT INTO activity_logs (entity_type, entity_id) VALUES ('customer', $d)`,
      { d: drop },
    );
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
    expect(gone.tax_id).toBe('515772564');
    const live = await rows(
      'SELECT name FROM customer_contacts WHERE customer_id = $k AND deleted_at IS NULL ORDER BY name',
      { k: keep },
    );
    expect(live.map((row) => row.name)).toEqual(['דנה', 'רון']);
    const dangling = await rows(
      `SELECT 1 FROM project_contact_links l JOIN customer_contacts c ON c.id = l.contact_id WHERE c.deleted_at IS NOT NULL
       UNION ALL SELECT 1 FROM quotation_execution_emails e JOIN customer_contacts c ON c.id = e.architect_contact_id WHERE c.deleted_at IS NOT NULL`,
    );
    expect(dangling).toEqual([]);
    const logs = await rows(`SELECT entity_id FROM activity_logs`);
    expect(logs[0].entity_id).toBe(keep);
  });

  it('refuses a duplicate that is synced to Priority, an unknown customer and a self merge', async () => {
    const service = new CustomerMergeService(postgres.database());
    await expect(service.merge(other, synced)).rejects.toThrow('Priority');
    await expect(service.merge(other, randomUUID())).rejects.toThrow('לא נמצא');
    await expect(service.merge(other, other)).rejects.toThrow('עצמו');
  });
});
