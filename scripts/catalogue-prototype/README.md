# Prototype catalogue import

Brings the prototype price list (`Gen-Air-Frontend/docs/prototype/items.json`, 1,862 rows) into `catalogue_items`
without touching live prices.

1. **Report (read-only)** – `report-differences.mjs` compares the list with the live catalogue and writes CSVs:
   missing equipment, missing products, price differences, description differences. It runs in a read-only
   transaction (`DATABASE_URL`) or from a JSON export (`--catalogue-json`).
2. **Insert-only migration** – `generate-missing-items-migration.mjs` writes
   `migrations/20261208090000_catalogue_prototype_missing_items.sql`. It adds products whose SKU does not exist
   (any status) and changes nothing else. It is idempotent.
3. **By hand** – AC equipment (role, system, type), price differences and description differences are decisions
   for a person, taken from the report. The migration deliberately does not do them.

Baseline check against the 31/10 seed (not the live data): 77 missing products, 160 missing AC-equipment rows,
76 price differences, 179 description differences.
