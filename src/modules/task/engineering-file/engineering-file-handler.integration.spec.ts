import { randomUUID } from 'node:crypto';
import { TIME_UNITS } from '@Constants/time.constant';
import { EngineeringFileRepository } from './engineering-file.repository';
import { EmbeddedPostgresFixture } from '../../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('case handlers on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const building = randomUUID();
  const apartment = randomUUID();
  const loose = randomUUID();
  const engineer = randomUUID();
  const buildingHandler = randomUUID();
  const biller = randomUUID();
  const run = async (statement: string, bind?: Record<string, string>) => {
    await postgres.database().query(statement, bind ? { bind } : undefined);
  };

  beforeAll(async () => {
    await postgres.start();
    await run(
      `CREATE TABLE users (id uuid PRIMARY KEY, first_name text, last_name text, deleted_at timestamptz)`,
    );
    await run(`CREATE TABLE projects (id uuid PRIMARY KEY, name text, parent_project_id uuid,
      case_handler_id uuid, billing_handler_id uuid, deleted_at timestamptz, updated_at timestamptz)`);
    await run(
      `CREATE TABLE project_members (project_id uuid, user_id uuid, role text)`,
    );
    await run(`CREATE TABLE tasks (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid, status text,
      task_type text, assignee_id uuid, deleted_at timestamptz, updated_at timestamptz)`);
    await run(
      `INSERT INTO users VALUES ($e,'אבי','לוי',NULL), ($h,'חנה','כהן',NULL), ($b,'בני','גבאי',NULL)`,
      {
        e: engineer,
        h: buildingHandler,
        b: biller,
      },
    );
    await run(
      `INSERT INTO projects (id, name, parent_project_id, case_handler_id, billing_handler_id)
      VALUES ($b,'מגדל',NULL,$h,$bi), ($a,'דירה 1',$b,NULL,NULL), ($l,'עצמאי',NULL,NULL,NULL)`,
      {
        b: building,
        h: buildingHandler,
        bi: biller,
        a: apartment,
        l: loose,
      },
    );
    await run(
      `INSERT INTO project_members VALUES ($a, $e, 'engineer'), ($l, $e, 'engineer')`,
      {
        a: apartment,
        e: engineer,
        l: loose,
      },
    );
  });

  afterAll(() => postgres.stop());

  it('resolves the handler: own, else the building, else the team engineer; billing from the building', async () => {
    const repository = new EngineeringFileRepository(postgres.database());

    const flat = await repository.owner(apartment);
    expect(flat?.owner).toBe('חנה כהן');
    expect(flat?.billingHandlerName).toBe('בני גבאי');
    expect((await repository.owner(loose))?.owner).toBe('אבי לוי');
    expect((await repository.owner(loose))?.billingHandlerId).toBeNull();

    await repository.setHandler(apartment, 'case', engineer);
    expect((await repository.owner(apartment))?.owner).toBe('אבי לוי');
  });

  it('moves open non-billing tasks to the new handler only', async () => {
    const repository = new EngineeringFileRepository(postgres.database());
    await run(
      `INSERT INTO tasks (project_id, status, task_type) VALUES
      ($a,'to_do','general'), ($a,'completed','general'), ($a,'to_do','billing')`,
      { a: apartment },
    );

    expect(await repository.reassignOpenTasks(apartment, buildingHandler)).toBe(
      1,
    );
    expect(await repository.userExists(buildingHandler)).toBe(true);
    expect(await repository.userExists(randomUUID())).toBe(false);
  });
});
