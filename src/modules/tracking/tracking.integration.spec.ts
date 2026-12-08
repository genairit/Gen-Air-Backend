import { randomUUID } from 'node:crypto';
import { TrackingService } from './tracking.service';
import { TIME_UNITS } from '@Constants/time.constant';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('tracking on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const userId = randomUUID();

  const run = async (statement: string, bind?: Record<string, string>) => {
    await postgres.database().query(statement, bind ? { bind } : undefined);
  };

  beforeAll(async () => {
    await postgres.start();
    await run(
      "CREATE TYPE task_status AS ENUM ('not_started', 'in_progress', 'completed')",
    );
    await run("CREATE TYPE task_type AS ENUM ('quotation', 'general')");
    await run(
      'CREATE TABLE users (id uuid PRIMARY KEY, first_name text, last_name text)',
    );
    await run(`CREATE TABLE tasks (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      assignee_id uuid, task_type task_type, status task_status, is_urgent boolean DEFAULT false,
      due_date timestamptz, deleted_at timestamptz)`);
    await run('CREATE TABLE quotations (status text, deleted_at timestamptz)');
    await run("INSERT INTO users VALUES ($a, 'דנה', 'כהן')", { a: userId });
    await run(
      `INSERT INTO tasks (assignee_id, task_type, status, is_urgent, due_date, deleted_at) VALUES
       ($a, 'quotation', 'in_progress', true, NULL, NULL),
       ($a, 'quotation', 'not_started', false, '2020-01-01', NULL),
       ($a, 'quotation', 'not_started', false, '2999-01-01', NULL),
       ($a, 'quotation', 'completed', true, NULL, NULL),
       ($a, 'general', 'not_started', true, NULL, now()),
       (NULL, 'general', 'not_started', false, NULL, NULL)`,
      { a: userId },
    );
    await run(
      "INSERT INTO quotations VALUES ('draft', NULL), ('draft', NULL), ('review', NULL), ('draft', now())",
    );
  });

  afterAll(() => postgres.stop());

  it('counts open and urgent tasks per employee and type, skipping done and deleted ones', async () => {
    const { tasks } = await new TrackingService(postgres.database()).get();
    const mine = tasks.find(
      (row) => row.assigneeId === userId && row.taskType === 'quotation',
    );
    const unassigned = tasks.find((row) => row.assigneeId === null);

    expect(mine).toMatchObject({
      assigneeName: 'דנה כהן',
      open: 3,
      urgent: 2,
    });
    expect(unassigned).toMatchObject({
      taskType: 'general',
      open: 1,
      urgent: 0,
    });
    expect(tasks).toHaveLength(2);
  });

  it('counts live quotations per status', async () => {
    const { quotations } = await new TrackingService(postgres.database()).get();

    expect(quotations).toEqual([
      { status: 'draft', count: 2 },
      { status: 'review', count: 1 },
    ]);
  });
});
