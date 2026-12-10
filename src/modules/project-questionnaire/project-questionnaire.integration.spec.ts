import { randomUUID } from 'node:crypto';
import { TIME_UNITS } from '@Constants/time.constant';
import { ProjectQuestionnaireService } from './project-questionnaire.service';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('project questionnaire on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const building = randomUUID();
  const apartment = randomUUID();
  const user = randomUUID();
  const run = async (statement: string, bind?: Record<string, string>) => {
    await postgres.database().query(statement, bind ? { bind } : undefined);
  };

  beforeAll(async () => {
    await postgres.start();
    await run('CREATE TABLE users (id uuid PRIMARY KEY)');
    await run(
      `CREATE TABLE projects (id uuid PRIMARY KEY, parent_project_id uuid, deleted_at timestamptz)`,
    );
    await run(`CREATE TABLE project_questionnaires (project_id uuid PRIMARY KEY REFERENCES projects(id),
      answers jsonb NOT NULL DEFAULT '{}'::jsonb, updated_by uuid REFERENCES users(id),
      updated_at timestamptz NOT NULL DEFAULT now())`);
    await run('INSERT INTO users VALUES ($u)', { u: user });
    await run('INSERT INTO projects VALUES ($b, NULL, NULL), ($a, $b, NULL)', {
      b: building,
      a: apartment,
    });
  });

  afterAll(() => postgres.stop());

  it('stores only non-empty answers and replaces them on the next save', async () => {
    const service = new ProjectQuestionnaireService(postgres.database());
    expect((await service.get(building)).answers).toBeNull();

    await service.save(
      building,
      { mamad: 'עומ"ר', special: ' כפול ', payHow: '' },
      user,
    );
    expect((await service.get(building)).answers).toEqual({
      mamad: 'עומ"ר',
      special: 'כפול',
    });

    await service.save(building, { sprinklers: 'כן' }, user);
    expect((await service.get(building)).answers).toEqual({ sprinklers: 'כן' });
  });

  it('keeps the coordinator contact with the answers', async () => {
    const service = new ProjectQuestionnaireService(postgres.database());
    await service.save(
      building,
      { coordinatorName: 'דנה', coordinatorPhone: '050-1234567' },
      user,
    );
    expect((await service.get(building)).answers).toEqual({
      coordinatorName: 'דנה',
      coordinatorPhone: '050-1234567',
    });
  });

  it('only buildings have a questionnaire', async () => {
    const service = new ProjectQuestionnaireService(postgres.database());
    await expect(service.get(apartment)).rejects.toThrow('לא נמצא');
    await expect(service.get(randomUUID())).rejects.toThrow('לא נמצא');
  });
});
