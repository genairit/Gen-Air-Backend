import { randomUUID } from 'node:crypto';
import { TIME_UNITS } from '@Constants/time.constant';
import { PlanTaskSyncService, planTaskChange } from './plan-task-sync.service';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';
import type { ActivityLogService } from '@Modules/activity-log/activity-log.service';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('plan to task sync', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const building = randomUUID();
  const flats = [randomUUID(), randomUUID()];
  const planTask = randomUUID();
  const buildingTask = randomUUID();
  const quoteTask = randomUUID();
  const activity = { recordEvent: jest.fn().mockResolvedValue(undefined) };
  const run = async (sql: string, bind: Record<string, unknown> = {}) =>
    postgres.database().query(sql, { bind: bind as never });
  const taskRow = async (id: string) => {
    const [rows] = (await run(
      `SELECT status, waiting_for AS "waitingFor", follow_up_at IS NOT NULL AS "hasFollowUp" FROM tasks WHERE id = $id`,
      { id },
    )) as unknown as [
      { status: string; waitingFor: string | null; hasFollowUp: boolean }[],
    ];

    return rows[0];
  };
  let service: PlanTaskSyncService;
  const sync = (
    project: string,
    status: Parameters<PlanTaskSyncService['sync']>[1],
  ) =>
    postgres
      .database()
      .transaction((transaction) =>
        service.sync(project, status, randomUUID(), transaction),
      );

  beforeAll(async () => {
    await postgres.start();
    service = new PlanTaskSyncService(
      postgres.database(),
      activity as unknown as ActivityLogService,
    );
    await run(
      `CREATE TABLE projects (id uuid PRIMARY KEY, parent_project_id uuid)`,
    );
    await run(`CREATE TABLE tasks (id uuid PRIMARY KEY, project_id uuid, task_type text, status text,
      waiting_for text, follow_up_at timestamptz, updated_at timestamptz, deleted_at timestamptz)`);
    await run(`CREATE TABLE engineering_drawings (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id uuid, version int, status text)`);
    await run(`INSERT INTO projects VALUES ($b, NULL), ($a, $b), ($c, $b)`, {
      b: building,
      a: flats[0],
      c: flats[1],
    });
    await run(
      `INSERT INTO tasks VALUES ($t, $a, 'planning', 'to_do', NULL, NULL, now(), NULL),
        ($bt, $b, 'planning', 'in_progress', NULL, NULL, now(), NULL),
        ($q, $a, 'quotation', 'to_do', NULL, NULL, now(), NULL)`,
      { t: planTask, a: flats[0], bt: buildingTask, b: building, q: quoteTask },
    );
  });

  afterAll(() => postgres.stop());

  it('maps plan statuses to task statuses', () => {
    expect(planTaskChange('executing').status).toBe('completed');
    expect(planTaskChange('review').status).toBe('sent_for_approval');
    expect(planTaskChange('sent')).toMatchObject({
      status: 'sent_for_approval',
      waitingFor: 'לקוח',
    });
    expect(planTaskChange('returned').status).toBe('in_progress');
  });

  it('moves the apartment task and the building task, never a quotation task', async () => {
    expect(await sync(flats[0], 'review')).toBe(2);
    expect(await taskRow(planTask)).toMatchObject({
      status: 'sent_for_approval',
      hasFollowUp: true,
    });
    expect(await taskRow(buildingTask)).toMatchObject({
      status: 'sent_for_approval',
    });
    expect((await taskRow(quoteTask)).status).toBe('to_do');
    expect(await sync(flats[0], 'review')).toBe(0);

    await sync(flats[0], 'sent');
    expect(await taskRow(planTask)).toMatchObject({ waitingFor: 'לקוח' });
  });

  it('completes the building task only when every apartment plan is executing', async () => {
    await run(
      `INSERT INTO engineering_drawings (project_id, version, status) VALUES ($a, 1, 'executing'), ($c, 1, 'complete')`,
      { a: flats[0], c: flats[1] },
    );
    await sync(flats[0], 'executing');
    expect((await taskRow(planTask)).status).toBe('completed');
    expect((await taskRow(buildingTask)).status).not.toBe('completed');

    await run(`UPDATE engineering_drawings SET status = 'executing'`);
    await sync(flats[1], 'executing');
    expect((await taskRow(buildingTask)).status).toBe('completed');
    expect(activity.recordEvent).toHaveBeenCalled();
  });
});
