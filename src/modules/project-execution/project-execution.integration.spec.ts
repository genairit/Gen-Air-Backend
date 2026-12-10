import { randomUUID } from 'node:crypto';
import { TIME_UNITS } from '@Constants/time.constant';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ProjectExecutionService } from './project-execution.service';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';
import type { ActivityLogService } from '@Modules/activity-log/activity-log.service';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('project execution on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const building = randomUUID();
  const apartments = [randomUUID(), randomUUID()];
  const standalone = randomUUID();
  const worker = randomUUID();
  const manager = randomUUID();
  const outsider = randomUUID();
  const asUser = (id: string, permissions: string[] = []) =>
    ({ id, permissions }) as unknown as IAuthorizedUser;
  const activity = { recordEvent: jest.fn().mockResolvedValue(undefined) };
  const run = async (statement: string, bind?: Record<string, unknown>) => {
    await postgres
      .database()
      .query(statement, bind ? { bind: bind as never } : undefined);
  };

  beforeAll(async () => {
    await postgres.start();
    await run(
      `CREATE TABLE users (id uuid PRIMARY KEY, first_name text, last_name text, deleted_at timestamptz)`,
    );
    await run(`CREATE TABLE projects (id uuid PRIMARY KEY, name text, parent_project_id uuid,
      customer_floor int, customer_apartment text, deleted_at timestamptz)`);
    await run(`CREATE TABLE project_execution_marks (project_id uuid REFERENCES projects(id), item_key text,
      state text CHECK (state IN ('done','na')), marked_by uuid REFERENCES users(id),
      marked_at timestamptz DEFAULT now(), PRIMARY KEY (project_id, item_key))`);
    await run(`CREATE TABLE project_execution_team (project_id uuid REFERENCES projects(id),
      user_id uuid REFERENCES users(id), PRIMARY KEY (project_id, user_id))`);
    await run(`CREATE TABLE project_execution_notes (project_id uuid PRIMARY KEY REFERENCES projects(id),
      note text, pipe_in text, updated_by uuid, updated_at timestamptz DEFAULT now())`);
    await run(`CREATE TABLE project_execution_terms (project_id uuid PRIMARY KEY REFERENCES projects(id),
      stages jsonb NOT NULL, updated_by uuid, updated_at timestamptz DEFAULT now())`);
    await run(
      `INSERT INTO users VALUES ($w, 'דנה', 'כהן', NULL), ($m, 'רון', 'לוי', NULL), ($o, 'גיל', 'בר', NULL)`,
      { w: worker, m: manager, o: outsider },
    );
    await run(
      `INSERT INTO projects VALUES ($b, 'בניין א', NULL, NULL, NULL, NULL),
        ($a1, 'דירה 2', $b, 2, '2', NULL), ($a2, 'דירה 1', $b, 1, '1', NULL),
        ($s, 'וילה', NULL, NULL, NULL, NULL)`,
      { b: building, a1: apartments[0], a2: apartments[1], s: standalone },
    );
  });

  afterAll(() => postgres.stop());

  it('lets a manager pick the team, then only the team ticks items', async () => {
    const service = new ProjectExecutionService(
      postgres.database(),
      activity as unknown as ActivityLogService,
    );
    const admin = asUser(manager, [PERMISSIONS.SETTINGS_MANAGE]);

    const empty = await service.get(building, asUser(worker));
    expect(empty.rows.map((row) => row.name)).toEqual(['דירה 1', 'דירה 2']);
    expect(empty.canMark).toBe(false);

    await service.setTeam(building, { userIds: [worker] }, admin);
    const view = await service.get(apartments[0], asUser(worker));
    expect(view.team.map((member) => member.name)).toEqual(['דנה כהן']);
    expect(view.rows.map((row) => row.projectId)).toEqual([apartments[0]]);
    expect(view.canMark).toBe(true);

    await expect(
      service.setMarks(
        apartments[0],
        { itemKeys: ['el'], state: 'done' },
        asUser(outsider),
      ),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      service.setMarks(
        building,
        { itemKeys: ['el'], state: 'done' },
        asUser(worker),
      ),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('keeps an execution note and pipe metres per apartment, for the team only', async () => {
    const service = new ProjectExecutionService(
      postgres.database(),
      activity as unknown as ActivityLogService,
    );
    const worked = asUser(worker);

    await service.setNotes(
      apartments[1],
      { note: ' לתאם מנוף ', pipeIn: '42.5' },
      worked,
    );
    const row = (await service.get(building, worked)).rows.find(
      (r) => r.projectId === apartments[1],
    );
    expect(row).toMatchObject({ note: 'לתאם מנוף', pipeIn: '42.5' });

    await service.setNotes(apartments[1], { note: '' }, worked);
    const cleared = (await service.get(building, worked)).rows.find(
      (r) => r.projectId === apartments[1],
    );
    expect(cleared).toMatchObject({ note: null, pipeIn: '42.5' });
    await expect(
      service.setNotes(apartments[1], { pipeIn: 'הרבה' }, worked),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.setNotes(apartments[1], { note: 'x' }, asUser(outsider)),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      service.setNotes(building, { note: 'x' }, worked),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('marks, overwrites and clears items and records who and when', async () => {
    const service = new ProjectExecutionService(
      postgres.database(),
      activity as unknown as ActivityLogService,
    );
    const worked = asUser(worker);

    await service.setMarks(
      apartments[0],
      { itemKeys: ['el', 'plumb'], state: 'done' },
      worked,
    );
    await service.setMarks(
      apartments[0],
      { itemKeys: ['plumb'], state: 'na' },
      worked,
    );
    let row = (await service.get(building, worked)).rows.find(
      (r) => r.projectId === apartments[0],
    );
    expect(row?.marks.el).toMatchObject({ state: 'done', by: 'דנה כהן' });
    expect(row?.marks.plumb.state).toBe('na');

    await service.setMarks(
      apartments[0],
      { itemKeys: ['el', 'plumb'], state: null },
      worked,
    );
    row = (await service.get(building, worked)).rows.find(
      (r) => r.projectId === apartments[0],
    );
    expect(row?.marks).toEqual({});
  });

  it('keeps a single row for a project without apartments and rejects team edits on an apartment', async () => {
    const service = new ProjectExecutionService(
      postgres.database(),
      activity as unknown as ActivityLogService,
    );
    const admin = asUser(manager, [PERMISSIONS.SETTINGS_MANAGE]);

    expect(
      (await service.get(standalone, admin)).rows.map((row) => row.name),
    ).toEqual(['וילה']);
    await expect(
      service.setTeam(apartments[0], { userIds: [] }, admin),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.setTeam(building, { userIds: [randomUUID()] }, admin),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('rewrites the building stages, keeps keys of unchanged items and only accepts known items', async () => {
    const service = new ProjectExecutionService(
      postgres.database(),
      activity as unknown as ActivityLogService,
    );
    const admin = asUser(manager, [PERMISSIONS.SETTINGS_MANAGE]);
    const worked = asUser(worker);

    expect((await service.get(building, admin)).stages).toHaveLength(5);
    await service.setMarks(
      apartments[0],
      { itemKeys: ['el'], state: 'done' },
      worked,
    );
    const view = await service.setTerms(
      building,
      {
        stages: [
          { name: 'שלב א', pct: 60, items: ['חשמל לפי תוכנית', 'סעיף חדש'] },
          { name: 'שלב ב', pct: 40, items: ['צנרת פנים'] },
        ],
      },
      admin,
    );
    expect(activity.recordEvent).toHaveBeenCalledWith(
      'project',
      building,
      expect.stringContaining('2 שלבים, 100%'),
      manager,
      building,
    );
    expect(view.stages.map((stage) => stage.id)).toEqual(['s1', 's2']);
    expect(view.stages[0].items[0].key).toBe('el');
    expect(view.stages[1].items[0].key).toBe('pin');
    const added = view.stages[0].items[1].key;
    expect(added).toMatch(/^x[0-9a-f]{8}$/);
    expect(
      view.rows.find((r) => r.projectId === apartments[0])?.marks.el.state,
    ).toBe('done');

    await service.setMarks(
      apartments[0],
      { itemKeys: [added], state: 'done' },
      worked,
    );
    await expect(
      service.setMarks(
        apartments[0],
        { itemKeys: ['plumb'], state: 'done' },
        worked,
      ),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.setTerms(
        apartments[0],
        {
          stages: view.stages.map((stage) => ({
            name: stage.name,
            pct: stage.pct,
            items: stage.items.map((item) => item.label),
          })),
        },
        admin,
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect((await service.get(apartments[0], worked)).stages).toHaveLength(2);
  });
});
