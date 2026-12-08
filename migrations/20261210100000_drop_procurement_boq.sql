-- Purpose: remove the development-only procurement BOQ, purchasing ledger and supplier agreement tables.
-- They are replaced by the BOQ estimate module (price list driven), added in the next migration.
-- Data loss (approved by the owner, development data): prod held 1 BOQ with 24 lines and no purchasing rows.
-- `materials` and `catalogue_item_materials` are kept.

DROP TABLE IF EXISTS purchase_record_corrections;
DROP TABLE IF EXISTS purchase_order_line_terms;
DROP TABLE IF EXISTS purchase_record_events;
DROP TABLE IF EXISTS purchase_record_lines;
DROP TABLE IF EXISTS purchase_records;
DROP TABLE IF EXISTS project_supplier_agreement_revisions;
DROP TABLE IF EXISTS project_supplier_agreements;
DROP TABLE IF EXISTS suppliers;
DROP TABLE IF EXISTS project_boq_revisions;
DROP TABLE IF EXISTS project_boq_lines;
DROP TABLE IF EXISTS project_boqs;

DROP FUNCTION IF EXISTS prevent_purchase_ledger_history_change();
DROP FUNCTION IF EXISTS prevent_supplier_agreement_revision_change();
DROP FUNCTION IF EXISTS prevent_project_boq_revision_change();
