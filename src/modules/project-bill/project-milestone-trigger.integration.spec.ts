import { randomUUID } from 'node:crypto';
import type { QueryTypes } from 'sequelize';
import { TIME_UNITS } from '@Constants/time.constant';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';
import { ProjectMilestoneTriggerService } from './project-milestone-trigger.service';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('milestone trigger on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const [building, apartment, other] = [
    randomUUID(),
    randomUUID(),
    randomUUID(),
  ];
  const reached = async (event: string, project = building) =>
    (
      (await postgres
        .database()
        .query(
          `SELECT is_reached FROM project_payment_milestones WHERE trigger_event = '${event}' AND project_id = '${project}'`,
          { type: 'SELECT' as QueryTypes.SELECT },
        )) as unknown as Array<{ is_reached: boolean }>
    )[0].is_reached;

  beforeAll(async () => {
    await postgres.start();
    const db = postgres.database();
    await db.query(
      `CREATE TABLE projects (id uuid PRIMARY KEY, parent_project_id uuid)`,
    );
    await db.query(`CREATE TABLE project_payment_milestones (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id uuid, trigger_event text, is_reached boolean DEFAULT false, updated_at timestamptz DEFAULT now())`);
    await db.query(
      `INSERT INTO projects VALUES ('${building}', NULL), ('${apartment}', '${building}'), ('${other}', NULL)`,
    );
    await db.query(`INSERT INTO project_payment_milestones (project_id, trigger_event) VALUES
      ('${building}', 'plans'), ('${building}', 'exec'), ('${building}', 'manual'), ('${other}', 'plans')`);
  });

  afterAll(() => postgres.stop());

  it('reaches only matching stages of the building, resolving an apartment to its building', async () => {
    const service = new ProjectMilestoneTriggerService(postgres.database());

    await expect(service.reach(apartment, 'plans')).resolves.toBe(1);
    expect(await reached('plans')).toBe(true);
    expect(await reached('exec')).toBe(false);
    expect(await reached('manual')).toBe(false);
    expect(await reached('plans', other)).toBe(false);
    await expect(service.reach(building, 'plans')).resolves.toBe(0);
  });
});
