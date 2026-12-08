import { randomUUID } from 'node:crypto';
import { TIME_UNITS } from '@Constants/time.constant';
import { ActivityLog } from './entities/activity-log.entity';
import { ActivityLogRepository } from './activity-log.repository';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('project timeline on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([ActivityLog]);
  const projectId = randomUUID();
  const otherProjectId = randomUUID();
  const userId = randomUUID();
  const stageA = randomUUID();
  const stageB = randomUUID();
  const taskId = randomUUID();
  const quotationId = randomUUID();

  const schema = [
    "CREATE TYPE task_status AS ENUM ('not_started', 'in_progress')",
    'CREATE TABLE users (id uuid PRIMARY KEY, first_name text, last_name text)',
    'CREATE TABLE project_stages (id uuid PRIMARY KEY, name text)',
    `CREATE TABLE project_stage_transitions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id uuid, from_stage_id uuid, to_stage_id uuid, changed_by_id uuid,
      created_at timestamptz(3) DEFAULT now())`,
    'CREATE TABLE tasks (id uuid PRIMARY KEY, title varchar(218), project_id uuid, deleted_at timestamptz(3))',
    `CREATE TABLE task_status_transitions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      task_id uuid, from_status task_status, to_status task_status, changed_by_id uuid,
      created_at timestamptz(3) DEFAULT now())`,
    'CREATE TABLE quotations (id uuid PRIMARY KEY, number varchar(40), deleted_at timestamptz)',
    'CREATE TABLE quotation_projects (quotation_id uuid, project_id uuid)',
    `CREATE TABLE quotation_lifecycle_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      quotation_id uuid, from_status text, to_status text, actor_id uuid, actor_name text,
      occurred_at timestamptz DEFAULT now())`,
    `CREATE TABLE activity_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id uuid, text varchar(500), actor_id uuid, created_at timestamptz DEFAULT now())`,
  ];

  beforeAll(async () => {
    const database = await postgres.start();
    for (const statement of schema) {
      await database.query(statement);
    }
    const rows: [string, Record<string, string>][] = [
      ["INSERT INTO users VALUES ($userId, 'דנה', 'כהן')", { userId }],
      [
        "INSERT INTO project_stages VALUES ($stageA, 'תכנון'), ($stageB, 'ביצוע')",
        { stageA, stageB },
      ],
      [
        `INSERT INTO project_stage_transitions (project_id, from_stage_id, to_stage_id, changed_by_id, created_at)
         VALUES ($projectId, $stageA, $stageB, $userId, '2026-12-01'),
                ($otherProjectId, NULL, $stageA, $userId, '2026-12-02')`,
        { projectId, otherProjectId, stageA, stageB, userId },
      ],
      [
        "INSERT INTO tasks VALUES ($taskId, 'לשלוח הצעה', $projectId, NULL)",
        { taskId, projectId },
      ],
      [
        `INSERT INTO task_status_transitions (task_id, from_status, to_status, changed_by_id, created_at)
         VALUES ($taskId, 'not_started', 'in_progress', $userId, '2026-12-03')`,
        { taskId, userId },
      ],
      [
        "INSERT INTO quotations VALUES ($quotationId, '2612-000001', NULL)",
        { quotationId },
      ],
      [
        'INSERT INTO quotation_projects VALUES ($quotationId, $projectId)',
        { quotationId, projectId },
      ],
      [
        `INSERT INTO quotation_lifecycle_events (quotation_id, from_status, to_status, actor_name, occurred_at)
         VALUES ($quotationId, 'draft', 'review', 'כפיר מור', '2026-12-04')`,
        { quotationId },
      ],
      [
        `INSERT INTO activity_logs (project_id, text, actor_id, created_at)
         VALUES ($projectId, 'התקשרתי ללקוח', $userId, '2026-12-05')`,
        { projectId, userId },
      ],
    ];
    for (const [statement, bind] of rows) {
      await database.query(statement, { bind });
    }
  });

  afterAll(() => postgres.stop());

  it('merges stage, task, quotation and note events of one project, newest first', async () => {
    const entries = await new ActivityLogRepository().findProjectTimeline(
      projectId,
    );

    expect(entries.map((entry) => entry.kind)).toEqual([
      'note',
      'quotation',
      'task',
      'stage',
    ]);
    expect(entries[0]).toMatchObject({
      actorName: 'דנה כהן',
      subject: 'התקשרתי ללקוח',
    });
    expect(entries[3]).toMatchObject({
      fromStatus: 'תכנון',
      toStatus: 'ביצוע',
    });
  });
});
