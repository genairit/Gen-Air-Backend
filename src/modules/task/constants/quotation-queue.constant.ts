// The chosen link matches the quotation task's primary document ordering.
const DOCUMENT_SOURCE = `
  FROM task_quotation_links link
  JOIN quotations q ON q.id = link.quotation_id AND q.deleted_at IS NULL
  LEFT JOIN quotation_customer_deliveries delivery
    ON q.status = 'approved' AND delivery.quotation_id = q.id AND delivery.source_version = q.version
  WHERE "Task".task_type = 'quotation' AND link.task_id = "Task".id
  ORDER BY link.is_primary DESC, link.created_at, link.quotation_id LIMIT 1`;

const DOCUMENT_STATUS = `CASE
  WHEN q.status = 'review' THEN 'sent_for_approval'
  WHEN delivery.accepted_at IS NOT NULL THEN 'completed'
  WHEN delivery.sent_at IS NOT NULL THEN 'waiting_for_response'
  ELSE NULL END`;

export const QUEUE_STATUS_SQL = `COALESCE((SELECT ${DOCUMENT_STATUS} ${DOCUMENT_SOURCE}), "Task".status::text)`;

export const QUEUE_QUOTATION_SQL = `(SELECT CASE WHEN ${DOCUMENT_STATUS} IS NULL THEN NULL
  ELSE jsonb_build_object('id', q.id, 'status', ${DOCUMENT_STATUS}, 'waitingFor', delivery.recipient,
    'followUpAt', delivery.follow_up_at) END ${DOCUMENT_SOURCE})`;
