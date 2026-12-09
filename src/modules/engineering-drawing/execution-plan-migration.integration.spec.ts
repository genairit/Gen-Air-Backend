import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { TIME_UNITS } from '@Constants/time.constant';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('execution-plan submissions copied into drawings', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const project = randomUUID();
  const other = randomUUID();
  const author = randomUUID();
  const reviewer = randomUUID();
  const quotation = randomUUID();
  const sql = readFileSync(
    join(
      __dirname,
      '../../../migrations/20261212110000_execution_plan_submissions_to_drawings.sql',
    ),
    'utf8',
  );
  const query = async <T extends object>(
    statement: string,
    bind: Record<string, unknown> = {},
  ): Promise<T[]> => {
    const [rows] = (await postgres
      .database()
      .query(statement, { bind: bind as never })) as unknown as [T[]];

    return rows;
  };

  beforeAll(async () => {
    await postgres.start();
    await query(
      `CREATE TABLE users (id uuid PRIMARY KEY, first_name text, last_name text)`,
    );
    await query(`CREATE TABLE engineering_drawings (id uuid PRIMARY KEY, project_id uuid NOT NULL,
      quotation_id uuid, quotation_version integer, submitter_id uuid NOT NULL, version integer NOT NULL,
      status text NOT NULL, drive_id text, drive_version text, file_name text, content bytea,
      checklist jsonb NOT NULL, events jsonb NOT NULL)`);
    await query(`CREATE TABLE execution_plan_submissions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      quotation_id uuid NOT NULL, project_id uuid NOT NULL, drive_file_id text NOT NULL,
      drive_file_version text NOT NULL, drive_file_name text NOT NULL, checklist jsonb NOT NULL,
      status text NOT NULL, submitted_by_id uuid NOT NULL, submitted_at timestamptz,
      reviewed_by_id uuid, reviewed_at timestamptz, return_comment text,
      created_at timestamptz NOT NULL DEFAULT now())`);
    await query(
      `INSERT INTO users VALUES ($a, 'דנה', 'כהן'), ($r, 'רון', 'לוי')`,
      { a: author, r: reviewer },
    );
    await query(
      `INSERT INTO engineering_drawings VALUES (gen_random_uuid(), $p, NULL, NULL, $a, 4, 'complete',
        'old', 'v1', 'old.pdf', '\\x01', '[]', '[]')`,
      { p: project, a: author },
    );
    const checklist = JSON.stringify([
      { key: 'a', label: 'פיזור CFM', confirmed: true },
      { key: 'b', label: 'מעבה ומיקום', confirmed: false },
    ]);
    const insert = (
      file: string,
      status: string,
      createdAt: string,
      projectId = project,
    ) =>
      query(
        `INSERT INTO execution_plan_submissions (quotation_id, project_id, drive_file_id, drive_file_version,
          drive_file_name, checklist, status, submitted_by_id, submitted_at, reviewed_by_id, reviewed_at,
          return_comment, created_at)
         VALUES ($q, $p, $f, 'v1', $f || '.pdf', $c::jsonb, $s, $a,
          CASE WHEN $s = 'draft' THEN NULL ELSE $t::timestamptz END,
          CASE WHEN $s IN ('approved','returned') THEN $r::uuid END,
          CASE WHEN $s IN ('approved','returned') THEN $t::timestamptz END,
          CASE WHEN $s = 'returned' THEN 'חסר מעבר אוויר' END, $t::timestamptz)`,
        {
          q: quotation,
          p: projectId,
          f: file,
          c: checklist,
          s: status,
          a: author,
          r: reviewer,
          t: createdAt,
        },
      );
    await insert('first', 'returned', '2026-12-01T08:00:00Z');
    await insert('second', 'approved', '2026-12-02T08:00:00Z');
    await insert('third', 'draft', '2026-12-03T08:00:00Z');
    await insert('gone', 'cancelled', '2026-12-04T08:00:00Z');
    await insert('solo', 'pending', '2026-12-05T08:00:00Z', other);
  });

  afterAll(() => postgres.stop());

  it('maps statuses, continues version numbers, and skips cancelled rows', async () => {
    await query(sql);
    const rows = await query<{
      projectId: string;
      version: number;
      status: string;
      driveId: string;
      checklist: string[];
      events: { status: string; note: string; actorName: string }[];
    }>(
      `SELECT project_id AS "projectId", version, status, drive_id AS "driveId", checklist, events
         FROM engineering_drawings WHERE drive_id <> 'old' ORDER BY project_id, version`,
    );
    const mine = rows.filter((row) => row.projectId === project);
    expect(mine.map((row) => [row.version, row.status, row.driveId])).toEqual([
      [5, 'returned', 'first'],
      [6, 'ready', 'second'],
      [7, 'planning', 'third'],
    ]);
    expect(mine[0].checklist).toEqual(['פיזור CFM']);
    expect(mine[0].events.map((event) => event.status)).toEqual([
      'review',
      'returned',
    ]);
    expect(mine[0].events[1]).toMatchObject({
      note: 'חסר מעבר אוויר',
      actorName: 'רון לוי',
    });
    expect(mine[2].events).toEqual([]);
    expect(
      rows.filter((row) => row.projectId === other).map((row) => row.version),
    ).toEqual([1]);
    expect(rows.some((row) => row.driveId === 'gone')).toBe(false);
  });

  it('is safe to run twice', async () => {
    await query(sql);
    const [{ n }] = await query<{ n: number }>(
      `SELECT count(*)::int AS n FROM engineering_drawings WHERE drive_id <> 'old'`,
    );
    expect(n).toBe(4);
  });
});
