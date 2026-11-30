-- Purpose: give every procurement material an estimated purchase cost per material unit (ILS, before VAT),
-- so purchase bill rows filled from the catalogue breakdowns arrive with their עלות already set.
-- Date: 2026-11-30
-- Must run after 2026-11-30-fill-catalogue-material-breakdowns.sql, which creates the materials priced here.
--
-- Where the costs come from, in order:
--   1. Materials created from a catalogue item (codes CAT-...) take that item's catalogue price, which is the
--      distributor price list the catalogue was imported from, in the same unit as the material.
--   2. Per-metre installation materials take the price of the matching catalogue consumable:
--      insulated copper from the 9 mm insulated copper coils (2100001-2100006, priced per 15 m coil, so divided
--      by 15) and cables from the per-metre cable lines (3100001, 3100003, 3100006-3100008).
--   3. Consumables whose catalogue price is 0 get a market estimate (rods, nuts, anchors, washers, brackets,
--      rubber feet, anti-vibration sets, drain hose, insulated flexible duct, round duct).
--   4. Equipment materials coded EQ-LG-<model> take the catalogue price of the same model.
-- Catalogue items priced 0 that are not covered above, and materials still marked needs_spec, keep a null cost:
-- the purchase bill shows them as missing a cost and they are filled in by hand.
-- unit_cost is commercial data, not part of a material's identity, so it is not written to the breakdown revisions.

BEGIN;

ALTER TABLE materials ADD COLUMN unit_cost numeric(16,4);
ALTER TABLE materials ADD CONSTRAINT chk_materials_unit_cost CHECK (unit_cost IS NULL OR unit_cost >= 0);
COMMENT ON COLUMN materials.unit_cost IS
  'Estimated purchase cost per material unit in ILS before VAT; null when unknown. Seeds estimated_unit_cost on purchase bill lines.';

-- 1. Catalogue-backed materials: the item the material was created from is its own fixed, quantity-1 link.
UPDATE materials material
SET unit_cost = source.price, updated_at = now()
FROM catalogue_item_materials link
JOIN catalogue_items source ON source.id = link.catalogue_item_id
WHERE link.material_id = material.id
  AND material.code LIKE 'CAT-%'
  AND link.basis = 'fixed'
  AND link.quantity_per_item = 1
  AND link.notes LIKE 'הפריט עצמו%'
  AND source.price > 0;

-- 2. Per-metre materials priced from catalogue consumables.
UPDATE materials material
SET unit_cost = round(source.price / priced.divisor, 4), updated_at = now()
FROM (VALUES
  ('PIPE-INS-1-4', '2100001', 15),
  ('PIPE-INS-3-8', '2100003', 15),
  ('PIPE-INS-1-2', '2100002', 15),
  ('PIPE-INS-5-8', '2100004', 15),
  ('PIPE-INS-3-4', '2100006', 15),
  ('PIPE-INS-7-8', '2100005', 15),
  ('CABLE-AC-5C', '3100003', 1),
  ('CABLE-SHIELD-2X18', '3100001', 1),
  ('CABLE-N2XY-5X2.5', '3100006', 1),
  ('CABLE-N2XY-5X6', '3100007', 1),
  ('CABLE-N2XY-5X10', '3100008', 1)
) AS priced(code, sku, divisor)
JOIN catalogue_items source ON source.sku = priced.sku AND source.deleted_at IS NULL AND source.status = 'active' AND source.price > 0
WHERE material.code = priced.code;

-- 3. Market estimates for consumables the catalogue prices at 0.
UPDATE materials material
SET unit_cost = estimate.cost, updated_at = now()
FROM (VALUES
  ('CAT-5400022', 8.00),   -- threaded rod 5/16, 1 m
  ('CAT-5400023', 0.30),   -- nut 5/16
  ('CAT-5400026', 0.40),   -- wall anchor
  ('WASHER-5-16', 0.25),   -- washer 5/16
  ('CAT-5100003', 55.00),  -- standard outdoor unit bracket
  ('CAT-5100004', 110.00), -- large C bracket
  ('CAT-5100005', 170.00), -- extra large C bracket
  ('CAT-5400008', 45.00),  -- large rubber feet set (4)
  ('CAT-5400009', 35.00),  -- small anti-vibration set
  ('DRAIN-HOSE-5-8', 3.50),
  ('FLEX-DUCT-8-INS', 28.00),
  ('DUCT-ROUND-4', 25.00)
) AS estimate(code, cost)
WHERE material.code = estimate.code
  AND (material.unit_cost IS NULL OR material.unit_cost = 0);

-- 4. Hand-mapped LG equipment, priced like the catalogue model it names.
UPDATE materials material
SET unit_cost = source.price, updated_at = now()
FROM catalogue_items source
WHERE material.code LIKE 'EQ-LG-%'
  AND material.status = 'active'
  AND material.unit_cost IS NULL
  AND source.sku = split_part(material.specification, ' ', 1)
  AND source.deleted_at IS NULL
  AND source.status = 'active'
  AND source.price > 0;

COMMIT;
