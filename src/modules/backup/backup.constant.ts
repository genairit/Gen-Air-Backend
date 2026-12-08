export interface IBackupSheet {
  name: string;
  /** Selects only the listed columns of live (not deleted) rows; no secrets or sync internals. */
  query: string;
  columns: { key: string; header: string; width: number }[];
}

const col = (key: string, header: string, width = 20) => ({
  key,
  header,
  width,
});

export const BACKUP_SHEETS: IBackupSheet[] = [
  {
    name: 'לקוחות',
    query: `SELECT name, tax_id, client_kind, phone, email, address, contact_name, payment_terms, created_at
              FROM customers WHERE deleted_at IS NULL ORDER BY name`,
    columns: [
      col('name', 'שם', 30),
      col('tax_id', 'ח.פ / ת.ז'),
      col('client_kind', 'סוג לקוח'),
      col('phone', 'טלפון'),
      col('email', 'אימייל', 28),
      col('address', 'כתובת', 28),
      col('contact_name', 'איש קשר'),
      col('payment_terms', 'תנאי תשלום'),
      col('created_at', 'נוצר'),
    ],
  },
  {
    name: 'אנשי קשר',
    query: `SELECT customer.name AS customer_name, contact.name, contact.role, contact.phone, contact.email
              FROM customer_contacts contact
              JOIN customers customer ON customer.id = contact.customer_id
             WHERE contact.deleted_at IS NULL ORDER BY customer.name, contact.name`,
    columns: [
      col('customer_name', 'לקוח', 30),
      col('name', 'שם', 24),
      col('role', 'תפקיד'),
      col('phone', 'טלפון'),
      col('email', 'אימייל', 28),
    ],
  },
  {
    name: 'פרויקטים',
    query: `SELECT project.code, project.name, project.phase, customer.name AS customer_name,
                    project.address, project.address_city, project.contact_name, project.contact_phone,
                    project.notes, project.created_at
               FROM projects project
               LEFT JOIN customers customer ON customer.id = project.customer_id
              WHERE project.deleted_at IS NULL ORDER BY project.created_at DESC`,
    columns: [
      col('code', 'קוד', 12),
      col('name', 'שם', 30),
      col('phase', 'שלב'),
      col('customer_name', 'לקוח', 28),
      col('address', 'כתובת', 28),
      col('address_city', 'עיר'),
      col('contact_name', 'איש קשר'),
      col('contact_phone', 'טלפון'),
      col('notes', 'הערות', 40),
      col('created_at', 'נוצר'),
    ],
  },
  {
    name: 'הצעות מחיר',
    query: `SELECT quotation.number, quotation.status, quotation.date, customer.name AS customer_name,
                    quotation.brand, quotation.discount_percent, quotation.vat_rate, quotation.version
               FROM quotations quotation
               LEFT JOIN customers customer ON customer.id = quotation.customer_id
              WHERE quotation.deleted_at IS NULL ORDER BY quotation.date DESC, quotation.number`,
    columns: [
      col('number', 'מספר', 18),
      col('status', 'סטטוס'),
      col('date', 'תאריך'),
      col('customer_name', 'לקוח', 28),
      col('brand', 'מותג'),
      col('discount_percent', 'הנחה %', 10),
      col('vat_rate', 'מע״מ %', 10),
      col('version', 'גרסה', 8),
    ],
  },
  {
    name: 'משימות',
    query: `SELECT task.title, task.task_type, task.status, task.is_urgent, task.due_date,
                    project.name AS project_name, concat_ws(' ', assignee.first_name, assignee.last_name) AS assignee_name, task.created_at
               FROM tasks task
               LEFT JOIN projects project ON project.id = task.project_id
               LEFT JOIN users assignee ON assignee.id = task.assignee_id
              WHERE task.deleted_at IS NULL ORDER BY task.created_at DESC`,
    columns: [
      col('title', 'כותרת', 36),
      col('task_type', 'סוג'),
      col('status', 'סטטוס'),
      col('is_urgent', 'דחוף', 8),
      col('due_date', 'יעד'),
      col('project_name', 'פרויקט', 28),
      col('assignee_name', 'אחראי'),
      col('created_at', 'נוצר'),
    ],
  },
];
