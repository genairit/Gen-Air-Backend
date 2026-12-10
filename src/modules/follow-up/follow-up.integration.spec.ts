import { randomUUID } from 'node:crypto';
import { FollowUpService } from './follow-up.service';
import { TIME_UNITS } from '@Constants/time.constant';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('follow-up notices on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const me = randomUUID();
  const other = randomUUID();
  const customer = randomUUID();

  const run = async (statement: string, bind?: Record<string, string>) => {
    await postgres.database().query(statement, bind ? { bind } : undefined);
  };
  const quote = (
    number: string,
    status: string,
    agent: string | null,
    ageDays: number,
  ) =>
    run(
      `INSERT INTO quotations (id, number, customer_id, sales_agent_id, created_by_id, status, updated_at)
       VALUES (gen_random_uuid(), '${number}', $c, ${agent ? '$a' : 'NULL'}, $m,
               '${status}', now() - make_interval(days => ${ageDays}))`,
      { c: customer, m: me, ...(agent ? { a: agent } : {}) },
    );

  beforeAll(async () => {
    await postgres.start();
    await run(`CREATE TABLE customers (id uuid PRIMARY KEY, name text)`);
    await run(`CREATE TABLE quotations (id uuid PRIMARY KEY, number text, customer_id uuid,
      sales_agent_id uuid, created_by_id uuid, status text, updated_at timestamptz, deleted_at timestamptz, remind_at timestamptz)`);
    await run(`CREATE TABLE quotation_customer_deliveries (quotation_id uuid, source_version int,
      sent_at timestamptz, follow_up_at timestamptz, accepted_at timestamptz)`);
    await run(
      `CREATE TABLE projects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, deleted_at timestamptz)`,
    );
    await run(`CREATE TABLE tasks (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text, status text,
      assignee_id uuid, project_id uuid, waiting_for text, follow_up_at timestamptz, deleted_at timestamptz)`);
    const project = randomUUID();
    await run(`INSERT INTO projects (id, name) VALUES ($p, 'מגדל')`, {
      p: project,
    });
    const task = (
      title: string,
      status: string,
      assignee: string,
      days: number,
    ) =>
      run(
        `INSERT INTO tasks (title, status, assignee_id, project_id, waiting_for, follow_up_at)
         VALUES ($t, $s, $a, $p, 'האדריכל', now() + make_interval(days => ${days}))`,
        { t: title, s: status, a: assignee, p: project },
      );
    await task('T-DUE', 'waiting_for_response', me, -1);
    await task('T-LATER', 'waiting_for_response', me, 2);
    await task('T-DONE', 'completed', me, -1);
    await task('T-OTHER', 'waiting_for_response', other, -1);
    await run(`CREATE TABLE engineering_drawings (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id uuid, submitter_id uuid, version int, status text, events jsonb, remind_at timestamptz)`);
    const plan = async (
      name: string,
      status: string,
      owner: string,
      ageDays: number,
    ) => {
      await run(`INSERT INTO projects (name) VALUES ($n)`, {
        n: name,
      });
      await run(
        `INSERT INTO engineering_drawings (project_id, submitter_id, version, status, events)
         SELECT id, $o, 1, $s,
                jsonb_build_array(jsonb_build_object('at', (now() - make_interval(days => ${ageDays}))::text))
           FROM projects WHERE name = $n`,
        { n: name, o: owner, s: status },
      );
    };
    await plan('P-STALE', 'planning', me, 5);
    await plan('P-FRESH', 'ready', me, 1);
    await plan('P-SENT', 'sent', me, 9);
    await plan('P-EXEC', 'executing', me, 9);
    await plan('P-OTHER', 'planning', other, 9);
    await run(`INSERT INTO customers VALUES ($c, 'אלון')`, { c: customer });
    await quote('D-OLD', 'draft', me, 5);
    await quote('D-NEW', 'draft', me, 1);
    await quote('D-OTHER', 'draft', other, 9);
    await quote('D-CREATOR', 'draft', null, 4);
    await quote('S-WAIT', 'approved', me, 6);
    await quote('S-SOON', 'approved', me, 6);
    await quote('S-DONE', 'approved', me, 6);
    await run(`INSERT INTO quotation_customer_deliveries
      SELECT id, 1, now() - interval '5 days',
        CASE number WHEN 'S-SOON' THEN now() + interval '1 day' ELSE now() - interval '2 days' END,
        CASE number WHEN 'S-DONE' THEN now() ELSE NULL END
      FROM quotations WHERE number LIKE 'S-%'`);
  });

  afterAll(() => postgres.stop());

  it('lists my stale drafts and quotes still waiting on the customer', async () => {
    const { quotations } = await new FollowUpService(
      postgres.database(),
    ).forUser(me);

    expect(
      quotations.map((notice) => `${notice.kind}:${notice.number}`).sort(),
    ).toEqual([
      'awaiting_customer:S-WAIT',
      'stale_draft:D-CREATOR',
      'stale_draft:D-OLD',
    ]);
    expect(quotations[0].customerName).toBe('אלון');
    expect(
      quotations.find((notice) => notice.number === 'S-WAIT')?.sourceVersion,
    ).toBe(1);
    expect(
      quotations.find((notice) => notice.number === 'D-OLD')?.sourceVersion,
    ).toBeNull();
  });

  it('counts every draft of mine, however recent', async () => {
    const { openDrafts } = await new FollowUpService(
      postgres.database(),
    ).forUser(me);

    expect(openDrafts).toBe(3);
  });

  it('waits for a draft left for later, and only for its owner', async () => {
    const service = new FollowUpService(postgres.database());
    const [row] = await postgres
      .database()
      .query<{ id: string }>(
        `SELECT id FROM quotations WHERE number = 'D-OLD'`,
        { type: 'SELECT' as never },
      );

    expect(await service.remindLater(row.id, other)).toBe(false);
    expect(await service.remindLater(row.id, me)).toBe(true);
    const numbers = (await service.forUser(me)).quotations.map(
      (notice) => notice.number,
    );
    expect(numbers).not.toContain('D-OLD');
    expect(numbers).toContain('D-CREATOR');
  });

  it('lists my tasks that wait for an answer and are past their follow-up date', async () => {
    const { tasks } = await new FollowUpService(postgres.database()).forUser(
      me,
    );

    expect(tasks.map((task) => task.title)).toEqual(['T-DUE']);
    expect(tasks[0]).toMatchObject({
      waitingFor: 'האדריכל',
      projectName: 'מגדל',
    });
  });

  it('lists my open plans that waited long enough, and waits when postponed', async () => {
    const service = new FollowUpService(postgres.database());

    expect((await service.forUser(me)).plans.map((p) => p.projectName)).toEqual(
      ['P-STALE'],
    );

    const [[stale]] = (await postgres
      .database()
      .query(
        `SELECT d.id FROM engineering_drawings d JOIN projects p ON p.id = d.project_id WHERE p.name = 'P-STALE'`,
      )) as [{ id: string }[], unknown];

    expect(await service.remindPlanLater(stale.id, other)).toBe(false);
    expect(await service.remindPlanLater(stale.id, me)).toBe(true);
    expect((await service.forUser(me)).plans).toEqual([]);
  });
});
