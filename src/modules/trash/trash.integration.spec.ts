import { randomUUID } from 'node:crypto';
import { TrashService } from './trash.service';
import { TIME_UNITS } from '@Constants/time.constant';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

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
      'CREATE TABLE projects (id uuid PRIMARY KEY, name text, deleted_at timestamptz)',
    );
    await run(
      'CREATE TABLE quotations (id uuid PRIMARY KEY, number text, deleted_at timestamptz)',
    );
    await run(
      'CREATE TABLE tasks (id uuid PRIMARY KEY, title text, deleted_at timestamptz)',
    );
    await run(
      "INSERT INTO customers VALUES ($a, 'אלון', '2026-12-01'), ($b, 'דנה', NULL)",
      { a: deletedCustomer, b: liveCustomer },
    );
    await run("INSERT INTO tasks VALUES ($a, 'לשלוח הצעה', '2026-12-05')", {
      a: deletedTask,
    });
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
});
