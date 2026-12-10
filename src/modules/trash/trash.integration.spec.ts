import { randomUUID } from 'node:crypto';
import { TrashService } from './trash.service';
import { TIME_UNITS } from '@Constants/time.constant';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

const orphanQuotation = '00000000-0000-4000-8000-0000000000a1';
const orphanCustomer = '00000000-0000-4000-8000-0000000000a2';

describe('trash on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const deletedCustomer = randomUUID();
  const liveCustomer = randomUUID();
  const duplicateDeleted = randomUUID();
  const deletedTask = randomUUID();

  const run = async (statement: string, bind?: Record<string, string>) => {
    await postgres.database().query(statement, bind ? { bind } : undefined);
  };

  beforeAll(async () => {
    await postgres.start();
    await run(
      'CREATE TABLE customers (id uuid PRIMARY KEY, name text, deleted_at timestamptz)',
    );
    await run(
      'CREATE UNIQUE INDEX uq_live_customer_name ON customers (name) WHERE deleted_at IS NULL',
    );
    await run(
      'CREATE TABLE projects (id uuid PRIMARY KEY, name text, customer_id uuid, deleted_at timestamptz)',
    );
    await run(
      'CREATE TABLE quotations (id uuid PRIMARY KEY, number text, customer_id uuid, version int DEFAULT 1, deleted_at timestamptz)',
    );
    await run(
      'CREATE TABLE tasks (id uuid PRIMARY KEY, title text, customer_id uuid, project_id uuid, deleted_at timestamptz)',
    );
    await run(
      'CREATE TABLE customer_contacts (id uuid PRIMARY KEY, name text, customer_id uuid, deleted_at timestamptz)',
    );
    await run(
      'CREATE TABLE project_boq_estimates (id uuid PRIMARY KEY, name text, project_id uuid, deleted_at timestamptz)',
    );
    await run(
      "INSERT INTO customers VALUES ($a, 'אלון', '2026-12-01'), ($b, 'דנה', NULL)",
      { a: deletedCustomer, b: liveCustomer },
    );
    await run(
      "INSERT INTO tasks VALUES ($a, 'לשלוח הצעה', NULL, NULL, '2026-12-05')",
      {
        a: deletedTask,
      },
    );
  });

  afterAll(() => postgres.stop());

  it('lists deleted rows of every kind, newest first', async () => {
    const service = new TrashService(postgres.database());
    const entries = await service.list();

    expect(entries.map((entry) => [entry.kind, entry.title])).toEqual([
      ['task', 'לשלוח הצעה'],
      ['customer', 'אלון'],
    ]);
  });

  it('restores a deleted row and refuses a missing one', async () => {
    const service = new TrashService(postgres.database());
    await service.restore('customer', deletedCustomer);

    expect((await service.list()).map((entry) => entry.kind)).toEqual(['task']);
    await expect(
      service.restore('customer', deletedCustomer),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('reports a name clash instead of restoring a duplicate', async () => {
    await run("INSERT INTO customers VALUES ($a, 'אלון', '2026-12-06')", {
      a: duplicateDeleted,
    });
    const service = new TrashService(postgres.database());

    await expect(
      service.restore('customer', duplicateDeleted),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('refuses to restore a row whose customer is still deleted', async () => {
    await run(
      "INSERT INTO quotations VALUES ($q, 'Q-1', $c, 4, '2026-12-06')",
      { q: orphanQuotation, c: orphanCustomer },
    );
    await run("INSERT INTO customers VALUES ($c, 'נעמי', '2026-12-06')", {
      c: orphanCustomer,
    });
    const service = new TrashService(postgres.database());

    await expect(
      service.restore('quotation', orphanQuotation),
    ).rejects.toMatchObject({ status: 409 });
    await service.restore('customer', orphanCustomer);
    await service.restore('quotation', orphanQuotation);
    const [restored] = await postgres
      .database()
      .query('SELECT version FROM quotations', { type: 'SELECT' as never });
    expect(restored).toEqual({ version: 5 });
  });

  it('lists and restores a deleted contact and BOQ estimate', async () => {
    const contact = randomUUID();
    const boq = randomUUID();
    await run(
      "INSERT INTO customer_contacts VALUES ($c, 'יוסי כהן', NULL, '2026-12-07')",
      { c: contact },
    );
    await run(
      "INSERT INTO project_boq_estimates VALUES ($b, 'כתב כמויות א', NULL, '2026-12-08')",
      { b: boq },
    );
    const service = new TrashService(postgres.database());

    const kinds = (await service.list())
      .filter((entry) => [contact, boq].includes(entry.id))
      .map((entry) => [entry.kind, entry.title]);
    expect(kinds).toEqual([
      ['boq', 'כתב כמויות א'],
      ['contact', 'יוסי כהן'],
    ]);
    await service.restore('contact', contact);
    await service.restore('boq', boq);
    expect(
      (await service.list()).some((entry) => [contact, boq].includes(entry.id)),
    ).toBe(false);
  });
});
