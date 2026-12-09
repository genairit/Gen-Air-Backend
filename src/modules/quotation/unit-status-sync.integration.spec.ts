import { randomUUID } from 'node:crypto';
import { TIME_UNITS } from '@Constants/time.constant';
import { UnitStatusSyncService, UNIT_STATUS } from './unit-status-sync.service';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';
import type { ActivityLogService } from '@Modules/activity-log/activity-log.service';
import { ProjectMilestoneTriggerService } from '@Modules/project-bill/project-milestone-trigger.service';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('apartment status follows its quote', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const building = randomUUID();
  const flat = randomUUID();
  const quote = randomUUID();
  const standardQuote = randomUUID();
  const actor = randomUUID();
  const activity = { recordEvent: jest.fn().mockResolvedValue(undefined) };
  let service: UnitStatusSyncService;
  const run = async (sql: string, bind: Record<string, unknown> = {}) =>
    postgres.database().query(sql, { bind: bind as never });
  const status = async () => {
    const [rows] = (await run(
      `SELECT unit_status AS s FROM projects WHERE id = $id`,
      {
        id: flat,
      },
    )) as unknown as [{ s: string | null }[]];

    return rows[0].s;
  };
  const sync = (id: string, event: 'sent' | 'accepted') =>
    postgres
      .database()
      .transaction((transaction) =>
        service.sync(id, event, actor, transaction),
      );
  const reset = (value: string | null) =>
    run(`UPDATE projects SET unit_status = $v WHERE id = $id`, {
      v: value,
      id: flat,
    });

  beforeAll(async () => {
    await postgres.start();
    service = new UnitStatusSyncService(
      postgres.database(),
      activity as unknown as ActivityLogService,
      new ProjectMilestoneTriggerService(postgres.database()),
    );
    await run(`CREATE TABLE projects (id uuid PRIMARY KEY, parent_project_id uuid,
      unit_status text, deleted_at timestamptz, updated_at timestamptz)`);
    await run(`CREATE TABLE project_payment_milestones (id serial PRIMARY KEY, project_id uuid,
      trigger_event text, is_reached boolean DEFAULT false, updated_at timestamptz)`);
    await run(
      `INSERT INTO project_payment_milestones (project_id, trigger_event) VALUES ($b, 'sign'), ($b, 'end')`,
      { b: building },
    );
    await run(
      `CREATE TABLE quotations (id uuid PRIMARY KEY, project_id uuid, apartment_offer_type text)`,
    );
    await run(
      `INSERT INTO projects VALUES ($b, NULL, NULL, NULL, now()), ($f, $b, NULL, NULL, now())`,
      {
        b: building,
        f: flat,
      },
    );
    await run(
      `INSERT INTO quotations VALUES ($a, $f, 'upgrade'), ($s, $f, 'standard'), ($c, $c, NULL)`,
      {
        a: quote,
        s: standardQuote,
        f: flat,
        c: randomUUID(),
      },
    );
  });

  afterAll(() => postgres.stop());

  it('moves an untouched apartment to "בטיפול" when its quote is sent, once', async () => {
    await sync(quote, 'sent');
    expect(await status()).toBe(UNIT_STATUS.IN_PROGRESS);
    activity.recordEvent.mockClear();
    await sync(quote, 'sent');
    expect(activity.recordEvent).not.toHaveBeenCalled();
  });

  it('approves by offer type when the customer accepts', async () => {
    await sync(quote, 'accepted');
    expect(await status()).toBe(UNIT_STATUS.UPGRADE);
    await reset(UNIT_STATUS.IN_PROGRESS);
    await sync(standardQuote, 'accepted');
    expect(await status()).toBe(UNIT_STATUS.STANDARD);
  });

  it('never overwrites a closed status and never moves a sent quote past "בטיפול"', async () => {
    await reset(UNIT_STATUS.NO_AC);
    await sync(quote, 'accepted');
    expect(await status()).toBe(UNIT_STATUS.NO_AC);
    await reset('מאושר – סטנדרט');
    await sync(quote, 'sent');
    expect(await status()).toBe('מאושר – סטנדרט');
    await reset('ערך מותאם אישית');
    await sync(quote, 'sent');
    expect(await status()).toBe('ערך מותאם אישית');
  });

  it('ignores quotes that are not on an apartment', async () => {
    await reset(null);
    await sync(randomUUID(), 'sent');
    expect(await status()).toBeNull();
  });

  it('an accepted quote is the signing: the building\'s "sign" stage falls due, other stages stay', async () => {
    await sync(quote, 'accepted');
    const [rows] = (await run(
      `SELECT trigger_event AS e, is_reached AS r FROM project_payment_milestones ORDER BY id`,
    )) as unknown as [{ e: string; r: boolean }[]];
    expect(rows).toEqual([
      { e: 'sign', r: true },
      { e: 'end', r: false },
    ]);
  });
});
