import {
  QUEUE_STATUS_SQL,
  QUEUE_QUOTATION_SQL,
} from '../constants/quotation-queue.constant';

import { PGlite } from '@electric-sql/pglite';

it('filters and counts only the current linked document decision while preserving manual and legacy tasks', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE TABLE tasks (id int, task_type text, status text, is_urgent boolean, assignee_id int);
      CREATE TABLE quotations (id int, status text, version int, deleted_at timestamp);
      CREATE TABLE task_quotation_links(task_id int, quotation_id int, is_primary boolean, created_at timestamp);
      CREATE TABLE quotation_customer_deliveries(quotation_id int, source_version int, recipient text, sent_at timestamp, accepted_at timestamp, follow_up_at timestamp);
      INSERT INTO tasks VALUES (1,'quotation','in_progress',false,1),(2,'general','sent_for_approval',true,1),(3,'quotation','in_progress',false,2);
      INSERT INTO quotations VALUES (10,'review',2,NULL);
      INSERT INTO task_quotation_links VALUES (1,10,true,now()),(2,10,true,now()),(3,10,true,now());
    `);
    const counts = () =>
      db.query(`SELECT ${QUEUE_STATUS_SQL} AS "queueStatus", "Task".is_urgent AS "queueUrgent", count(*)::int AS count
      FROM tasks "Task" WHERE assignee_id=1 GROUP BY "queueStatus","queueUrgent" ORDER BY "queueUrgent"`);
    const first = async () => (await counts()).rows[0];
    expect(await first()).toMatchObject({
      queueStatus: 'sent_for_approval',
      count: 1,
    });
    await db.exec(
      "UPDATE quotations SET status='approved', version=3; INSERT INTO quotation_customer_deliveries VALUES(10,2,'old',now(),NULL,now());",
    );
    expect(await first()).toMatchObject({ queueStatus: 'in_progress' });
    await db.exec(
      "INSERT INTO quotation_customer_deliveries VALUES(10,3,'customer',now(),NULL,now());",
    );
    expect((await counts()).rows).toEqual([
      { queueStatus: 'waiting_for_response', queueUrgent: false, count: 1 },
      { queueStatus: 'sent_for_approval', queueUrgent: true, count: 1 },
    ]);
    const page = await db.query(
      `SELECT ${QUEUE_QUOTATION_SQL} AS document FROM tasks "Task" WHERE assignee_id=1 AND ${QUEUE_STATUS_SQL}='waiting_for_response'`,
    );
    expect(page.rows).toHaveLength(1);
    expect(page.rows[0]).toMatchObject({
      document: {
        id: 10,
        status: 'waiting_for_response',
        waitingFor: 'customer',
      },
    });
    await db.exec(
      'UPDATE quotation_customer_deliveries SET accepted_at=now() WHERE source_version=3',
    );
    expect(await first()).toMatchObject({ queueStatus: 'completed' });
    await db.exec('UPDATE quotations SET deleted_at=now()');
    expect(await first()).toMatchObject({ queueStatus: 'in_progress' });
  } finally {
    await db.close();
  }
});
