# Drop procurement BOQ and purchasing tables

Apply the adjacent SQL before deploying the backend that no longer contains the `project-boq`,
`purchase-record` and `supplier-agreement` modules. It drops `project_boqs`, `project_boq_lines`,
`project_boq_revisions`, `purchase_records` (+ lines, events, corrections, order line terms),
`suppliers`, `project_supplier_agreements` (+ revisions) and their immutability trigger functions.

**Destructive.** Prod held 1 BOQ with 24 lines and empty purchasing tables; the owner confirmed this is
development data. There is no rollback other than restoring a backup. `materials` and
`catalogue_item_materials` stay. The `project_boq.*` permission keys stay and are reused by the BOQ
estimate module.
