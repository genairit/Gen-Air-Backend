-- Purpose: price equipment materials that were created by hand from a catalogue item
-- (codes EQ-CAT-<catalogue item id>) with that item's catalogue price, like the CAT- materials.
-- Date: 2026-11-30
-- Must run after 2026-11-30-set-material-unit-costs.sql, which adds materials.unit_cost.
-- Only fills a missing cost; a cost already set is kept.
BEGIN;

UPDATE materials material
SET unit_cost = source.price, updated_at = now()
FROM catalogue_items source
WHERE material.code ~* '^EQ-CAT-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND source.id = substring(material.code FROM 8)::uuid
  AND material.unit_cost IS NULL
  AND source.price > 0;

COMMIT;
