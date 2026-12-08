import { randomUUID } from 'node:crypto';
import type { QueryTypes } from 'sequelize';
import { TIME_UNITS } from '@Constants/time.constant';
import { CustomerContactMergeService } from './customer-contact-merge.service';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('contact merge on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);
  const [keep, drop, other] = [randomUUID(), randomUUID(), randomUUID()];
  const [p1, p2, customer] = [randomUUID(), randomUUID(), randomUUID()];
  const rows = async (sql: string) =>
    (await postgres
      .database()
      .query(sql, { type: 'SELECT' as QueryTypes.SELECT })) as unknown as Array<
      Record<string, unknown>
    >;

  beforeAll(async () => {
    await postgres.start();
    const db = postgres.database();
    await db.query(`CREATE TABLE customer_contacts (id uuid PRIMARY KEY, name text, phone text,
      email text, role text, deleted_at timestamptz, updated_at timestamptz DEFAULT now())`);
    await db.query(`CREATE TABLE project_contact_links (project_id uuid, contact_id uuid, role text,
      is_primary boolean DEFAULT false, updated_at timestamptz DEFAULT now(), PRIMARY KEY (project_id, contact_id))`);
    await db.query(
      `CREATE TABLE quotation_execution_emails (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), architect_contact_id uuid)`,
    );
    await db.query(
      `CREATE TABLE customers (id uuid PRIMARY KEY, primary_contact_id uuid, updated_at timestamptz DEFAULT now())`,
    );
    await db.query(`INSERT INTO customer_contacts (id, name, phone, email, role) VALUES
      ('${keep}', 'דנה', NULL, 'd@x.co', ''), ('${drop}', 'דנה כהן', '050', 'old@x.co', 'אדריכלית'),
      ('${other}', 'אחר', NULL, NULL, NULL)`);
    await db.query(`INSERT INTO project_contact_links VALUES
      ('${p1}', '${keep}', NULL, false), ('${p1}', '${drop}', NULL, true), ('${p2}', '${drop}', 'x', false)`);
    await db.query(
      `INSERT INTO quotation_execution_emails (architect_contact_id) VALUES ('${drop}')`,
    );
    await db.query(
      `INSERT INTO customers (id, primary_contact_id) VALUES ('${customer}', '${drop}')`,
    );
  });

  afterAll(() => postgres.stop());

  it('moves every reference, fills empty details and archives the duplicate', async () => {
    const service = new CustomerContactMergeService(postgres.database());

    await expect(service.merge(keep, drop)).resolves.toEqual({
      projectLinks: 1,
      quotationEmails: 1,
    });

    const links = await rows(
      `SELECT project_id, contact_id, is_primary FROM project_contact_links ORDER BY project_id`,
    );
    expect(links).toHaveLength(2);
    expect(links.every((link) => link.contact_id === keep)).toBe(true);
    expect(links.find((link) => link.project_id === p1)?.is_primary).toBe(true);
    expect(
      (
        await rows(
          `SELECT architect_contact_id FROM quotation_execution_emails`,
        )
      )[0].architect_contact_id,
    ).toBe(keep);
    expect(
      (await rows(`SELECT primary_contact_id FROM customers`))[0]
        .primary_contact_id,
    ).toBe(keep);
    const kept = (
      await rows(
        `SELECT phone, email, role FROM customer_contacts WHERE id = '${keep}'`,
      )
    )[0];
    expect(kept).toEqual({ phone: '050', email: 'd@x.co', role: 'אדריכלית' });
    expect(
      (
        await rows(
          `SELECT deleted_at FROM customer_contacts WHERE id = '${drop}'`,
        )
      )[0].deleted_at,
    ).not.toBeNull();
  });

  it('refuses to merge a contact with itself or with an archived one', async () => {
    const service = new CustomerContactMergeService(postgres.database());

    await expect(service.merge(keep, keep)).rejects.toThrow();
    await expect(service.merge(keep, drop)).rejects.toThrow();
  });
});
