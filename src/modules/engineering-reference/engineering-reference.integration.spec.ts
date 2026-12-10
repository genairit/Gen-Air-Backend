import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { QueryTypes } from 'sequelize';
import { TIME_UNITS } from '@Constants/time.constant';
import { EngineeringReferenceService } from './engineering-reference.service';
import { validateEngineeringReference } from './engineering-reference.validation';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('engineering reference sets on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const user = '33333333-3333-4333-8333-333333333333';
  let service: EngineeringReferenceService;

  beforeAll(async () => {
    await postgres.start();
    const db = postgres.database();
    await db.query(`CREATE TABLE users (id uuid PRIMARY KEY)`);
    await db.query(`INSERT INTO users VALUES ('${user}')`);
    await db.query(
      readFileSync(
        join(
          __dirname,
          '../../../migrations/20261217400100_engineering_reference_sets.sql',
        ),
        'utf8',
      ),
    );
    service = new EngineeringReferenceService(db);
  });

  afterAll(() => postgres.stop());

  it('seeds the six datasets and every seeded copy passes validation', async () => {
    const sets = await service.list();
    expect(sets.map((set) => set.key)).toEqual([
      'connectionTables',
      'drillingPrices',
      'heatingTemplate',
      'pipeLimits',
      'repairPrices',
      'tamaPriceList',
    ]);
    for (const set of sets) {
      expect(validateEngineeringReference(set.key, set.data)).toBeNull();
    }
    const pipe = sets.find((set) => set.key === 'pipeLimits')
      ?.data as unknown[];
    expect(pipe.length).toBe(48);
  });

  it('saves a valid edit and refuses a malformed one', async () => {
    const sets = await service.list();
    const tama = sets.find((set) => set.key === 'tamaPriceList')?.data as {
      lines: unknown[][];
    };
    const edited = {
      ...tama,
      lines: [...tama.lines, ['9999', 'שורה חדשה', "יח'", 12]],
    };
    const saved = await service.save('tamaPriceList', edited, user);
    const savedTama = saved.find((set) => set.key === 'tamaPriceList')
      ?.data as { lines: unknown[][] };
    expect(savedTama.lines.at(-1)?.[1]).toBe('שורה חדשה');
    await expect(
      service.save('tamaPriceList', { ...tama, lines: [['x']] }, user),
    ).rejects.toThrow('כל שורה');
    await expect(service.save('nope', {}, user)).rejects.toThrow(
      'מערך לא מוכר',
    );
    const rows = await postgres
      .database()
      .query<{ updatedBy: string }>(
        `SELECT updated_by_id AS "updatedBy" FROM engineering_reference_sets WHERE key='tamaPriceList'`,
        { type: QueryTypes.SELECT },
      );
    expect(rows[0]?.updatedBy).toBe(user);
  });

  it('rejects a combination that is not digits joined by plus', () => {
    expect(
      validateEngineeringReference('connectionTables', {
        combos: { M2: '12+12 oops' },
        names: {},
        order: [],
        brands: {},
      }),
    ).toContain('oops');
  });
});
