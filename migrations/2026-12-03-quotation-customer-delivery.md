# Engineering quotation delivery

Apply `2026-12-03-quotation-customer-delivery.sql` after the quotation publication ledger and before deploying the backend and frontend. Apply the script in one database transaction. It allows the reviewed and internally approved PDF revisions to occupy the same quotation folder. Existing publication operations, archived files, and historical orders retain their original kind and bytes.

The customer delivery and SMTP attempt tables start empty. Historical internal approvals provide no evidence of a customer send or acceptance. To send a historical quotation published as an order, return it to editing and submit the current quotation for review and approval again. The app preserves its previous publication history.

Use the existing SMTP delivery settings and test allowlist. Confirm the approved quotation PDF is published, send to an allowed recipient, and verify its recorded revision and follow-up. If SMTP delivery is uncertain, verify the recipient received the document before recording manual confirmation. After verifying nonreceipt, record that decision to enable another attempt. The original attempt remains in history. Roll back application code while retaining these tables and publication history if needed. Reinstating the former unique-by-kind index after new revisions exist would reject valid data.
