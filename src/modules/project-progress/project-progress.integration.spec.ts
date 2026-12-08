import { randomUUID } from 'node:crypto';
import { TIME_UNITS } from '@Constants/time.constant';
import { ProjectProgressService } from './project-progress.service';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('project progress on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const building = randomUUID();
  const first = randomUUID();
  const second = randomUUID();
  const empty = randomUUID();
  const worker = randomUUID();
  const run = async (statement: string, bind?: Record<string, unknown>) => {
    await postgres
      .database()
      .query(statement, bind ? { bind: bind as never } : undefined);
  };
  const service = () => new ProjectProgressService(postgres.database());

  beforeAll(async () => {
    await postgres.start();
    await run(
      `CREATE TABLE users (id uuid PRIMARY KEY, first_name text, last_name text)`,
    );
    await run(`CREATE TABLE projects (id uuid PRIMARY KEY, name text, parent_project_id uuid,
      customer_floor int, customer_apartment text, deleted_at timestamptz)`);
    await run(`CREATE TABLE tasks (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid,
      title text, task_type text, status text, is_urgent boolean DEFAULT false,
      assignee_id uuid, updated_at timestamptz DEFAULT now(), deleted_at timestamptz)`);
    await run(`INSERT INTO users VALUES ($w, 'דנה', 'כהן')`, { w: worker });
    await run(
      `INSERT INTO projects VALUES ($b, 'בניין', NULL, NULL, NULL, NULL),
        ($f, 'דירה 2', $b, 1, '2', NULL), ($s, 'דירה 1', $b, 1, '1', NULL),
        ($e, 'דירה 3', $b, 2, '3', NULL)`,
      { b: building, f: first, s: second, e: empty },
    );
    await run(
      `INSERT INTO tasks (project_id, title, task_type, status, is_urgent, assignee_id, updated_at) VALUES
        ($f, 'ישן', 'general', 'completed', false, NULL, now() - interval '2 day'),
        ($f, 'חדש', 'quotation', 'in_progress', true, $w, now()),
        ($s, 'נמחק', 'general', 'to_do', false, NULL, now()),
        ($b, 'בבניין', 'general', 'to_do', false, NULL, now() - interval '1 day')`,
      { f: first, s: second, b: building, w: worker },
    );
    await run(`UPDATE tasks SET deleted_at = now() WHERE title = 'נמחק'`);
  });
  afterAll(() => postgres.stop());

  test('lists apartments in floor order with their latest live task', async () => {
    const progress = await service().get(building);

    expect(progress.rows.map((row) => row.name)).toEqual([
      'דירה 1',
      'דירה 2',
      'דירה 3',
    ]);
    expect(progress.rows[0]).toMatchObject({ taskCount: 0, latest: null });
    expect(progress.rows[1]).toMatchObject({
      taskCount: 2,
      latest: { title: 'חדש', status: 'in_progress', assignee: 'דנה כהן' },
    });
    expect(progress.rows[2].latest).toBeNull();
  });

  test('open tasks skip completed and deleted ones, urgent first', async () => {
    const progress = await service().get(building);

    expect(progress.openTaskCount).toBe(2);
    expect(progress.openTasks.map((task) => task.title)).toEqual([
      'חדש',
      'בבניין',
    ]);
  });

  test('an unknown project is not found', async () => {
    await expect(service().get(randomUUID())).rejects.toThrow('לא נמצא');
  });
});
