import { randomUUID } from 'node:crypto';
import { Project } from './entities/project.entity';
import { TIME_UNITS } from '@Constants/time.constant';
import { ProjectRepository } from './project.repository';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('project deletion blockers on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const busy = randomUUID();
  const empty = randomUUID();
  const run = async (statement: string, bind?: Record<string, unknown>) => {
    await postgres
      .database()
      .query(statement, bind ? { bind: bind as never } : undefined);
  };

  beforeAll(async () => {
    await postgres.start();
    Object.defineProperty(Project, 'sequelize', {
      value: postgres.database(),
      configurable: true,
    });
    await run(
      `CREATE TABLE quotations (id uuid PRIMARY KEY, deleted_at timestamptz)`,
    );
    await run(
      `CREATE TABLE quotation_projects (quotation_id uuid, project_id uuid)`,
    );
    await run(
      `CREATE TABLE engineering_drawings (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid)`,
    );
    await run(
      `CREATE TABLE execution_plan_submissions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid)`,
    );
    await run(`CREATE TABLE tasks (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid,
      status text, deleted_at timestamptz)`);
    const live = randomUUID();
    const gone = randomUUID();
    await run(`INSERT INTO quotations VALUES ($l, NULL), ($g, now())`, {
      l: live,
      g: gone,
    });
    await run(`INSERT INTO quotation_projects VALUES ($l, $p), ($g, $p)`, {
      l: live,
      g: gone,
      p: busy,
    });
    await run(
      `INSERT INTO engineering_drawings (project_id) VALUES ($p), ($p)`,
      { p: busy },
    );
    await run(
      `INSERT INTO execution_plan_submissions (project_id) VALUES ($p)`,
      { p: busy },
    );
    await run(
      `INSERT INTO tasks (project_id, status, deleted_at) VALUES
        ($p, 'to_do', NULL), ($p, 'completed', NULL), ($p, 'to_do', now())`,
      { p: busy },
    );
  });
  afterAll(async () => {
    Reflect.deleteProperty(Project, 'sequelize');
    await postgres.stop();
  });

  test('counts live quotes, every plan and only open live tasks', async () => {
    await expect(
      new ProjectRepository().countDeletionBlockers(busy),
    ).resolves.toEqual({ quotations: 1, plans: 3, openTasks: 1 });
  });

  test('a project with nothing inside has no blockers', async () => {
    await expect(
      new ProjectRepository().countDeletionBlockers(empty),
    ).resolves.toEqual({ quotations: 0, plans: 0, openTasks: 0 });
  });
});
