import type {
  DrawingEvent,
  EngineeringDrawing,
} from './engineering-drawing.constant';

import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { TIME_UNITS } from '@Constants/time.constant';
import { blankPlanData } from './engineering-drawing.constant';
import { EngineeringDrawingRepository } from './engineering-drawing.repository';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('engineering drawing repository (plan drawer columns)', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const project = randomUUID();
  const author = randomUUID();
  let repository: EngineeringDrawingRepository;
  const event = (status: DrawingEvent['status'], note = ''): DrawingEvent => ({
    status,
    note,
    at: new Date().toISOString(),
    actorId: author,
    actorName: 'דנה',
    recipient: '',
    checks: [],
  });
  const plan = (version: number): EngineeringDrawing => ({
    id: randomUUID(),
    version,
    fileName: null,
    driveId: null,
    driveVersion: null,
    submitterId: author,
    status: 'planning',
    quotationId: null,
    quotationVersion: null,
    ...blankPlanData(),
    checklist: ['a', 'b'],
    events: [event('planning')],
  });
  const inTransaction = <T>(work: (transaction: never) => Promise<T>) =>
    postgres.database().transaction(work as never);

  beforeAll(async () => {
    await postgres.start();
    const db = postgres.database();
    await db.query(
      `CREATE TABLE users (id uuid PRIMARY KEY, first_name text, last_name text)`,
    );
    await db.query(
      `CREATE TABLE projects (id uuid PRIMARY KEY, name text, parent_project_id uuid, deleted_at timestamptz)`,
    );
    await db.query(`CREATE TABLE engineering_drawings (id uuid PRIMARY KEY, project_id uuid NOT NULL,
      quotation_id uuid, quotation_version integer, submitter_id uuid NOT NULL, version integer NOT NULL,
      status text NOT NULL, drive_id text, drive_version text, file_name text, content bytea,
      checklist jsonb NOT NULL, events jsonb NOT NULL, UNIQUE(project_id, version))`);
    await db.query(
      readFileSync(
        join(__dirname, '../../../migrations/20261217300000_plan_drawer.sql'),
        'utf8',
      ),
    );
    await db.query(`INSERT INTO users VALUES ('${author}', 'דנה', 'כהן')`);
    await db.query(
      `INSERT INTO projects VALUES ('${project}', 'פרויקט', NULL, NULL)`,
    );
    repository = new EngineeringDrawingRepository(db);
  });
  afterAll(() => postgres.stop());

  it('starts with the plan drawer defaults and round-trips patches and transitions', async () => {
    const created = plan(1);
    await inTransaction((transaction) =>
      repository.insert(project, created, null, transaction),
    );
    const [fresh] = await repository.list(project);
    expect(fresh).toMatchObject({
      files: {},
      fileHistory: [],
      checks: [],
      review: null,
      driveDrift: null,
      sends: [],
    });
    const files = {
      pdf: {
        id: 'p',
        title: 'plan.pdf',
        url: 'u',
        folder: 'PDF',
        modified: '',
        at: 'x',
        by: 'y',
        ver: 1,
      },
    };
    await inTransaction((transaction) =>
      repository.patch(
        created.id,
        { files, checks: ['a'] },
        event('planning', 'סונכרן'),
        transaction,
      ),
    );
    await inTransaction((transaction) =>
      repository.advance(created.id, event('planning'), transaction, {
        sends: [{ at: 'x', by: 'y', to: 'ביצוע', files: [], note: '' }],
        clientSnapshot: { pdf: { id: 'p', title: 'plan.pdf', modified: '' } },
      }),
    );
    const [saved] = await repository.list(project);
    expect(saved.files).toEqual(files);
    expect(saved.checks).toEqual(['a']);
    expect(saved.sends).toHaveLength(1);
    expect(saved.clientSnapshot).toEqual({
      pdf: { id: 'p', title: 'plan.pdf', modified: '' },
    });
    expect(saved.events).toHaveLength(3);
  });

  it('flags drift in the plans list and removes a plan', async () => {
    const [latest] = await repository.list(project, true);
    await inTransaction((transaction) =>
      repository.patch(
        latest.id,
        {
          driveDrift: [
            {
              slot: 'dwg',
              id: 'd',
              url: 'u',
              title: 't',
              folder: 'DWG',
              sent: '',
              modified: '',
            },
          ],
        },
        null,
        transaction,
      ),
    );
    const listed = await repository.listLatestPerProject();
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      hasDrift: true,
      submitterName: 'דנה כהן',
    });
    await inTransaction((transaction) =>
      repository.remove(latest.id, transaction),
    );
    expect(await repository.list(project)).toHaveLength(0);
  });
});
