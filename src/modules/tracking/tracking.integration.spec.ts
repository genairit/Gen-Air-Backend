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
      due_date timestamptz, created_at timestamptz DEFAULT now(), deleted_at timestamptz)`);
    await run(`CREATE TABLE quotations (status text, kind text DEFAULT 'quote', sales_agent_id uuid,
      created_at timestamptz DEFAULT now(), cancellation_history jsonb DEFAULT '[]', deleted_at timestamptz)`);
    await run(
      'CREATE TABLE engineering_drawings (project_id uuid, version int, status text)',
    );
    await run(`CREATE TABLE catalogue_price_changes (actor_id uuid, summary text,
      created_at timestamptz DEFAULT now(), undone_at timestamptz)`);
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
      "INSERT INTO quotations (status, deleted_at) VALUES ('draft', NULL), ('draft', NULL), ('review', NULL), ('draft', now())",
    );
    await run(
      `INSERT INTO quotations (status, sales_agent_id, cancellation_history) VALUES
       ('approved', $a, '[]'), ('approved', $a, '[]'),
       ('cancelled', $a, '[{"reason":"יקר מדי"},{"reason":"נבחר מתחרה"}]'),
       ('cancelled', NULL, '[]')`,
      { a: userId },
    );
    await run(`INSERT INTO engineering_drawings VALUES
      ('11111111-1111-1111-1111-111111111111', 1, 'review'), ('11111111-1111-1111-1111-111111111111', 2, 'sent'),
      ('22222222-2222-2222-2222-222222222222', 1, 'sent')`);
    await run(
      "INSERT INTO catalogue_price_changes (actor_id, summary) VALUES ($a, 'עלייה של 5%')",
      { a: userId },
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

    expect(quotations).toEqual(
      expect.arrayContaining([
        { status: 'draft', count: 2 },
        { status: 'review', count: 1 },
        { status: 'approved', count: 2 },
        { status: 'cancelled', count: 2 },
      ]),
    );
  });

  it('summarizes plans by latest stage, close rate per agent and month, cancel reasons and price changes', async () => {
    const tracking = await new TrackingService(postgres.database()).get();

    expect(tracking.plans).toEqual([{ status: 'sent', count: 2 }]);
    const mine = tracking.agents.find((row) => row.name === 'דנה כהן');
    expect(mine).toEqual({ name: 'דנה כהן', sent: 3, won: 2 });
    expect(tracking.months).toHaveLength(1);
    expect(tracking.months[0]).toMatchObject({ sent: 5, won: 2 });
    expect(tracking.cancelReasons).toEqual(
      expect.arrayContaining([
        { reason: 'נבחר מתחרה', count: 1 },
        { reason: 'לא צוין', count: 1 },
      ]),
    );
    expect(tracking.priceChanges).toMatchObject([
      { summary: 'עלייה של 5%', by: 'דנה כהן', undone: false },
    ]);
  });
});
