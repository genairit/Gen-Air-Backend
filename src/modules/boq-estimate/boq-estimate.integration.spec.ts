import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { TIME_UNITS } from '@Constants/time.constant';
import { BoqEstimateService } from './boq-estimate.service';
import { BoqEstimateExportService } from './boq-estimate-export.service';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('BOQ estimate on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const user = {
    id: randomUUID(),
    permissions: [],
  } as unknown as IAuthorizedUser;
  const project = randomUUID();

  beforeAll(async () => {
    await postgres.start();
    const db = postgres.database();
    await db.query(`CREATE TABLE users (id uuid PRIMARY KEY)`);
    await db.query(
      `CREATE TABLE projects (id uuid PRIMARY KEY, deleted_at timestamptz)`,
    );
    await db.query(`CREATE TABLE quotations (id uuid PRIMARY KEY)`);
    await db.query(`CREATE TABLE catalogue_items (sku text, description text, unit text,
      price numeric, capacity_btu int, status text, deleted_at timestamptz)`);
    await db.query(`INSERT INTO users VALUES ('${user.id}')`);
    await db.query(`INSERT INTO projects VALUES ('${project}', NULL)`);
    await db.query(
      `INSERT INTO catalogue_items VALUES ('ARNU09', 'מאייד LG 9000 BTU', 'יח''', 2100, 9000, 'active', NULL)`,
    );
    await db.query(
      readFileSync(
        join(__dirname, '../../../migrations/20261210110000_boq_estimate.sql'),
        'utf8',
      ),
    );
    await db.query(
      readFileSync(
        join(
          __dirname,
          '../../../migrations/20261210130000_boq_estimate_quotation.sql',
        ),
        'utf8',
      ),
    );
  });

  afterAll(() => postgres.stop());

  const type = {
    id: 't1',
    name: 'דירה 24',
    count: 2,
    system: 'mc' as const,
    equip: 'MC-54000',
    pipe: '1.9+8.3+2.8',
    duct: 'pm' as const,
    ductSegs: '4.5+3.3',
    bends: 2,
    grS: '0.70+1.10+1.10+0.85',
    grR: '0.90+1.10+0.90',
    ga: 1,
    mamad: true,
  };

  it('seeds the editable lists from the prototype', async () => {
    const service = new BoqEstimateService(postgres.database());
    const settings = await service.settings();
    expect(settings.prices).toHaveLength(38);
    expect(settings.smokeItems).toHaveLength(118);
    expect(settings.params.ductSpare).toBe(30);
    expect(settings.modelMap[0]).toEqual({
      model: 'EMD 45T',
      code: 'MC-39000',
    });
  });

  it('prices a stored estimate from the live price list', async () => {
    const service = new BoqEstimateService(postgres.database());
    const created = await service.create(
      project,
      { name: 'המתלה 4', scope: 'ac', data: { types: [type] } },
      user,
    );
    expect(created.result.types[0].total).toBe(22463.4);
    expect(created.result.typesTotal).toBe(44926.8);

    const settings = await service.settings();
    const edited = settings.prices.map((item) =>
      item.code === 'IN-MC' ? { ...item, price: 8000 } : item,
    );
    await service.savePrices({ items: edited }, user);
    const reread = await service.get(created.id);
    expect(reread.result.types[0].total).toBe(22963.4);
  });

  it('falls back to the catalogue and stores smoke rows', async () => {
    const service = new BoqEstimateService(postgres.database());
    const created = await service.create(
      project,
      {
        name: 'VRF',
        scope: 'ac',
        data: {
          types: [
            {
              id: 'w',
              name: 'עילי',
              system: 'wa',
              units: [{ code: 'ARNU09' }],
            },
          ],
          smoke: { rows: [{ code: 'SM-SE', qty: 3 }] },
        },
      },
      user,
    );
    expect(
      created.result.types[0].lines.find((line) => line.code === 'ARNU09')
        ?.priceSource,
    ).toBe('catalogue');
    expect(created.result.smokeTotal).toBe(
      (Math.round((400 / 0.7) * 100) / 100) * 3,
    );
  });

  it('rejects bad data, soft deletes and exports xlsx', async () => {
    const service = new BoqEstimateService(postgres.database());
    await expect(
      service.create(
        project,
        { name: 'x', scope: 'ac', data: { types: [{ id: 1 }] } as never },
        user,
      ),
    ).rejects.toThrow();
    await expect(
      service.create(
        randomUUID(),
        { name: 'x', scope: 'ac', data: { types: [] } },
        user,
      ),
    ).rejects.toThrow('הפרויקט לא נמצא');

    const [first] = await service.list(project);
    const file = await new BoqEstimateExportService(service).export(first.id);
    expect(file.buffer.subarray(0, 2).toString()).toBe('PK');
    expect(file.filename.endsWith('.xlsx')).toBe(true);

    await service.remove(first.id, user);
    await expect(service.get(first.id)).rejects.toThrow('כתב הכמויות לא נמצא');
  });

  it('replaces the price list and params', async () => {
    const service = new BoqEstimateService(postgres.database());
    const after = await service.savePrices(
      {
        items: [
          {
            code: 'A',
            description: 'a',
            unit: "יח'",
            price: 5,
            category: 'ציוד',
          },
        ],
      },
      user,
    );
    expect(after.prices.map((item) => item.code)).toEqual(['A']);
    const params = { ...after.params, ductSpare: 10 };
    const saved = await service.saveParams(
      { params, modelMap: [{ model: 'M', code: 'A' }] },
      user,
    );
    expect(saved.params.ductSpare).toBe(10);
    expect(saved.modelMap).toEqual([{ model: 'M', code: 'A' }]);
  });
});
