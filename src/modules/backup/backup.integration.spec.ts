import { BackupService } from './backup.service';
import { TIME_UNITS } from '@Constants/time.constant';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

jest.setTimeout(TIME_UNITS.MINUTE_MS);

describe('backup export on PostgreSQL', () => {
  const postgres = new EmbeddedPostgresFixture([]);

  beforeAll(async () => {
    await postgres.start();
    const db = postgres.database();
    await db.query(
      `CREATE TABLE users (id uuid PRIMARY KEY, first_name text, last_name text)`,
    );
    await db.query(`CREATE TABLE customers (id uuid PRIMARY KEY, name text, tax_id text, client_kind text,
      phone text, email text, address text, contact_name text, payment_terms text,
      created_at timestamptz DEFAULT now(), deleted_at timestamptz)`);
    await db.query(`CREATE TABLE customer_contacts (id uuid PRIMARY KEY, customer_id uuid, name text,
      role text, phone text, email text, deleted_at timestamptz)`);
    await db.query(`CREATE TABLE projects (id uuid PRIMARY KEY, code text, name text, phase text,
      customer_id uuid, address text, address_city text, contact_name text, contact_phone text,
      notes text, created_at timestamptz DEFAULT now(), deleted_at timestamptz)`);
    await db.query(`CREATE TABLE quotations (id uuid PRIMARY KEY, number text, status text, date date,
      customer_id uuid, brand text, discount_percent numeric, vat_rate numeric, version int,
      deleted_at timestamptz)`);
    await db.query(`CREATE TABLE tasks (id uuid PRIMARY KEY, title text, task_type text, status text,
      is_urgent boolean, due_date timestamptz, project_id uuid, assignee_id uuid,
      created_at timestamptz DEFAULT now(), deleted_at timestamptz)`);
    await db.query(`INSERT INTO customers (id, name) VALUES
      ('00000000-0000-0000-0000-000000000001', 'live'),
      ('00000000-0000-0000-0000-000000000002', 'gone')`);
    await db.query(
      `UPDATE customers SET deleted_at = now() WHERE name = 'gone'`,
    );
  });

  afterAll(async () => postgres.stop());

  it('runs every sheet query and leaves out deleted rows', async () => {
    const service = new BackupService(postgres.database());
    const { buffer, filename } = await service.exportWorkbook(
      new Date('2026-12-08T00:00:00Z'),
    );
    const { Workbook } = await import('exceljs');
    const book = new Workbook();
    await book.xlsx.load(buffer as unknown as ArrayBuffer);

    expect(filename).toContain('2026-12-08');
    expect(book.getWorksheet('לקוחות')?.rowCount).toBe(2);
    expect(book.worksheets).toHaveLength(5);
  });
});
