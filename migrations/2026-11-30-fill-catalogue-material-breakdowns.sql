-- Purpose: give every catalogue item that has no material breakdown yet a breakdown, so purchase
-- bills (כתבי רכש) can be generated from quotations and bills of quantities.
-- Date: 2026-11-30
--
-- Rules (per one catalogue unit):
--   * Equipment (indoor, outdoor, split unit, branch kit, controller, central controller) and
--     physical goods map to themselves: one material per catalogue item, quantity 1.
--   * Air-conditioning units also get standard installation materials. Amounts are default
--     estimates for a typical installation: a pre-insulated copper pair sized by capacity
--     (4 m for wall and floor splits, matching the catalogue's "up to 4 m of piping" lines;
--     5 m for ceiling, ducted and VRF units), drain hose, interconnect or shielded cable, PVC
--     tape, wall anchors, ceiling hanging hardware, flexible duct for ducted units and an
--     outdoor mounting set sized by capacity.
--   * Lengths that depend on the site (VRF outdoor power cable, central controller cabling) are
--     project measurements without a default quantity.
--   * Per-metre piping services map to one metre of a typical copper pair, drain and cable.
--   * Installation services for customer-supplied units (התקנת מאייד / מזגן קיים, פירוק והתקנת,
--     הכנה למאייד עתידי) carry the same installation materials as a new unit, without the unit.
--   * Services, labour, discounts, taxes and placeholder rows get no materials.
--   * Items that already have a breakdown are left untouched.
BEGIN;

LOCK TABLE materials, catalogue_item_materials, catalogue_item_material_revisions
  IN SHARE ROW EXCLUSIVE MODE;

-- Materials sold by length; catalogue products for these are rolls or coils.
INSERT INTO materials (code, name, category, specification, unit, status, notes) VALUES
  ('PIPE-INS-1-4', 'צינור נחושת מבודד 1/4 אינץ׳', 'צנרת נחושת', 'קוטר 1/4 אינץ׳, בידוד 9 מ״מ', 'm', 'active', 'צנרת נוזל ליחידות קטנות.'),
  ('PIPE-INS-3-8', 'צינור נחושת מבודד 3/8 אינץ׳', 'צנרת נחושת', 'קוטר 3/8 אינץ׳, בידוד 9 מ״מ', 'm', 'active', ''),
  ('PIPE-INS-1-2', 'צינור נחושת מבודד 1/2 אינץ׳', 'צנרת נחושת', 'קוטר 1/2 אינץ׳, בידוד 9 מ״מ', 'm', 'active', ''),
  ('PIPE-INS-5-8', 'צינור נחושת מבודד 5/8 אינץ׳', 'צנרת נחושת', 'קוטר 5/8 אינץ׳, בידוד 9 מ״מ', 'm', 'active', ''),
  ('PIPE-INS-3-4', 'צינור נחושת מבודד 3/4 אינץ׳', 'צנרת נחושת', 'קוטר 3/4 אינץ׳, בידוד 9 מ״מ', 'm', 'active', ''),
  ('PIPE-INS-7-8', 'צינור נחושת מבודד 7/8 אינץ׳', 'צנרת נחושת', 'קוטר 7/8 אינץ׳, בידוד 9 מ״מ', 'm', 'active', ''),
  ('DRAIN-HOSE-5-8', 'צינור ניקוז שרשורי לבן 5/8', 'ניקוז', 'קוטר 5/8 אינץ׳', 'm', 'active', ''),
  ('CABLE-AC-5C', 'כבל חיבור מזגן 5 גידים (3+2)', 'חשמל ותקשורת', '5 גידים', 'm', 'active', 'הזנה ופיקוד בין יחידה פנימית לחיצונית.'),
  ('CABLE-SHIELD-2X18', 'כבל תקשורת מסוכך 1X2X18 AWG', 'חשמל ותקשורת', '1X2X18 AWG', 'm', 'active', 'תקשורת VRF ובקרים.'),
  ('CABLE-N2XY-5X2.5', 'כבל הזנה N2XY FR-1 5X2.5', 'חשמל ותקשורת', '5X2.5 ממ״ר', 'm', 'active', 'הזנה למעבה; אורך לפי תוואי.'),
  ('CABLE-N2XY-5X6', 'כבל הזנה N2XY FR-1 5X6', 'חשמל ותקשורת', '5X6 ממ״ר', 'm', 'active', 'הזנה למעבה; אורך לפי תוואי.'),
  ('CABLE-N2XY-5X10', 'כבל הזנה N2XY FR-1 5X10', 'חשמל ותקשורת', '5X10 ממ״ר', 'm', 'active', 'הזנה למעבה; אורך לפי תוואי.'),
  ('WASHER-5-16', 'דסקית למוט הברגה 5/16', 'אביזרי תלייה', 'קוטר 5/16 אינץ׳', 'unit', 'active', ''),
  ('FLEX-DUCT-8-INS', 'שרשור אוויר 8 אינץ׳ כולל בידוד', 'תיעול', 'קוטר 8 אינץ׳, מבודד', 'm', 'active', 'פיזור אוויר ליחידה מתועלת.')
ON CONFLICT (code) DO NOTHING;

CREATE TEMP TABLE fill_items ON COMMIT DROP AS
SELECT
  item.id,
  item.sku,
  coalesce(nullif(btrim(item.description), ''), item.sku) AS label,
  item.brand,
  item.description,
  item.unit AS catalogue_unit,
  item.equipment_role AS role,
  coalesce(nullif(item.system_type, ''), '') AS system,
  coalesce(item.equipment_types->>0, '') AS variant,
  CASE
    WHEN item.equipment_role = 'other' AND item.description ~ '^(התקנת מאייד|התקנת מזגן קיים|פירוק והתקנת|הכנה למאייד עתידי)'
      THEN CASE WHEN item.description ~ '2\.5 כ' THEN 24000 ELSE 18000 END
    ELSE item.capacity_btu
  END AS btu,
  CASE
    WHEN item.equipment_role IN ('indoor', 'outdoor', 'unit', 'header', 'control', 'central')
      THEN item.equipment_role
    WHEN item.equipment_role = 'other'
      AND item.description ~ '^(התקנת מאייד|התקנת מזגן קיים|פירוק והתקנת|הכנה למאייד עתידי)'
      THEN 'install_service'
    WHEN item.equipment_role = 'pipe'
      OR (item.equipment_role = 'other' AND item.unit IN ('מטר', 'מט.') AND item.description ~ 'צנרת')
      THEN 'pipe_service'
    WHEN item.equipment_role = 'other'
      AND item.description !~ '(התקנ|פירוק|הובלה|תכנון|מיפוי|ביקור|עבודות|עבודה|הזמנת|זיכוי|מכס|מס בולים|מע.מ|ריבית|עכבון|הלוואת|שעות|לחיוב|פרטי|סה"כ|פריט כללי|מוצר כללי|כמות צנרת|המחיר כולל|משיכה|הסבת|קידוח|מילוי גז|הכנה|הכנות|הכנת|עשרוני|זדבה|דאג|סוואנה|אספקה והתקנת|לפי תוכנית|לפי תכנית|^מערכת (מיזוג|חימום))'
      AND item.sku !~* '(discount|refund)'
      AND btrim(coalesce(nullif(item.description, ''), item.sku)) <> ''
      THEN 'goods'
  END AS kind
FROM catalogue_items item
WHERE item.deleted_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM catalogue_item_materials link WHERE link.catalogue_item_id = item.id
  );

DELETE FROM fill_items WHERE kind IS NULL OR btrim(label) = '';

-- Installation profile, pipe allowance and pipe diameters of each air-conditioning item.
ALTER TABLE fill_items
  ADD COLUMN profile text,
  ADD COLUMN pipe_metres numeric,
  ADD COLUMN liquid text,
  ADD COLUMN gas text,
  ADD COLUMN material_code text;

UPDATE fill_items SET profile = CASE
  WHEN kind = 'install_service' AND description ~ 'נסתר' THEN 'split_ducted'
  WHEN kind = 'install_service' AND description ~ 'מעבה' THEN NULL
  WHEN kind = 'install_service' THEN 'split_wall'
  WHEN kind = 'unit' AND variant = 'נייד' THEN NULL
  WHEN kind = 'unit' AND variant = 'עילי' THEN 'split_wall'
  WHEN kind = 'unit' THEN 'split_ducted'
  WHEN kind = 'indoor' AND system = 'VRF' AND variant = 'עילי' THEN 'vrf_wall'
  WHEN kind = 'indoor' AND system = 'VRF' AND variant = 'אנכי' THEN 'vrf_floor'
  WHEN kind = 'indoor' AND system = 'VRF' AND variant IN ('לחץ בינוני', 'לחץ נמוך', 'נסתר צר / זריקה ישירה') THEN 'vrf_ducted'
  WHEN kind = 'indoor' AND system = 'VRF' AND variant IN ('לחץ גבוה', 'אוויר צח') THEN 'vrf_air_handler'
  WHEN kind = 'indoor' AND system = 'VRF' THEN 'vrf_ceiling'
  WHEN kind = 'indoor' AND variant = 'עילי' THEN 'split_wall'
  WHEN kind = 'indoor' AND variant = 'אנכי' THEN 'split_floor'
  WHEN kind = 'indoor' AND variant IN ('לחץ בינוני', 'לחץ נמוך', 'נסתר צר / זריקה ישירה') THEN 'split_ducted'
  WHEN kind = 'indoor' AND variant IN ('לחץ גבוה', 'אוויר צח') THEN 'vrf_air_handler'
  WHEN kind = 'indoor' THEN 'split_ceiling'
END;

UPDATE fill_items SET pipe_metres = CASE
  WHEN profile IN ('split_wall', 'split_floor') THEN 4
  WHEN profile IS NOT NULL THEN 5
END;

UPDATE fill_items SET liquid = CASE
  WHEN profile LIKE 'vrf%' AND coalesce(btu, 30000) <= 19200 THEN '1-4'
  WHEN profile LIKE 'vrf%' AND coalesce(btu, 30000) <= 96000 THEN '3-8'
  WHEN profile LIKE 'vrf%' THEN '1-2'
  WHEN coalesce(btu, 18000) <= 18500 THEN '1-4'
  ELSE '3-8'
END, gas = CASE
  WHEN profile LIKE 'vrf%' AND coalesce(btu, 30000) <= 19200 THEN '1-2'
  WHEN profile LIKE 'vrf%' AND coalesce(btu, 30000) <= 54600 THEN '5-8'
  WHEN profile LIKE 'vrf%' AND coalesce(btu, 30000) <= 96000 THEN '3-4'
  WHEN profile LIKE 'vrf%' THEN '7-8'
  WHEN coalesce(btu, 18000) <= 12500 THEN '3-8'
  WHEN coalesce(btu, 18000) <= 18500 THEN '1-2'
  WHEN coalesce(btu, 18000) <= 30000 THEN '5-8'
  ELSE '3-4'
END
WHERE profile IS NOT NULL;

-- One material per equipment item and per physical good, coded from the catalogue SKU.
UPDATE fill_items target SET material_code = coded.code
FROM (
  SELECT id,
    CASE WHEN count(*) OVER (PARTITION BY base) > 1 OR base = 'CAT-'
      THEN base || '-' || upper(left(id::text, 8)) ELSE base END AS code
  FROM (
    SELECT id, 'CAT-' || trim(BOTH '-' FROM upper(regexp_replace(sku, '[^A-Za-z0-9]+', '-', 'g'))) AS base
    FROM fill_items WHERE kind NOT IN ('pipe_service', 'install_service')
  ) bases
) coded
WHERE target.id = coded.id;

UPDATE fill_items SET material_code = material_code || '-' || upper(left(id::text, 8))
WHERE material_code IS NOT NULL
  AND EXISTS (SELECT 1 FROM materials m WHERE m.code = fill_items.material_code);

INSERT INTO materials (code, name, category, specification, unit, status, notes)
SELECT material_code,
  left(label, 200),
  CASE kind
    WHEN 'indoor' THEN 'ציוד - יחידה פנימית'
    WHEN 'outdoor' THEN 'ציוד - מעבה'
    WHEN 'unit' THEN 'ציוד - מזגן'
    WHEN 'header' THEN 'ציוד - הסתעפות'
    WHEN 'control' THEN 'בקרה'
    WHEN 'central' THEN 'בקרה מרכזית'
    ELSE 'אביזרים וחומרים'
  END,
  left(concat_ws(' · ', nullif(sku, ''), nullif(brand, '')), 300),
  CASE WHEN catalogue_unit IN ('מטר', 'מט.') THEN 'm'
       WHEN catalogue_unit = 'מ"ר' THEN 'sqm'
       ELSE 'unit' END,
  'active',
  'נוצר מפריט הקטלוג; אותה יחידה כמו בקטלוג.'
FROM fill_items WHERE material_code IS NOT NULL
ON CONFLICT (code) DO NOTHING;

-- Count-based installation parts reuse the catalogue's own consumables when they exist.
CREATE TEMP TABLE fill_parts ON COMMIT DROP AS
SELECT part.slot, part.key, material.id AS material_id
FROM (VALUES
  (6, 'rods', '5400022'), (7, 'nuts', '5400023'),
  (9, 'anchors', '5400026'), (5, 'tape', '5300001'),
  (11, 'bracket_standard', '5100003'), (11, 'bracket_large', '5100004'),
  (11, 'bracket_extra_large', '5100005'), (11, 'feet', '5400008'),
  (12, 'damper', '5400009')
) AS part(slot, key, sku)
JOIN catalogue_items source ON source.sku = part.sku AND source.deleted_at IS NULL
JOIN materials material ON material.code = 'CAT-' || part.sku
UNION ALL
SELECT 8, 'washers', id FROM materials WHERE code = 'WASHER-5-16';

CREATE TEMP TABLE fill_links (
  catalogue_item_id uuid,
  material_id uuid,
  quantity numeric,
  basis text,
  slot integer,
  notes text
) ON COMMIT DROP;

-- The item itself.
INSERT INTO fill_links
SELECT item.id, material.id, 1, 'fixed', 0, 'הפריט עצמו; יחידה אחת לכל יחידת קטלוג.'
FROM fill_items item JOIN materials material ON material.code = item.material_code;

-- Copper pair.
INSERT INTO fill_links
SELECT item.id, material.id, item.pipe_metres, 'fixed', 1,
  'קו נוזל. הערכת ברירת מחדל של ' || item.pipe_metres || ' מ׳ להתקנה טיפוסית; לעדכן לפי מדידה.'
FROM fill_items item JOIN materials material ON material.code = 'PIPE-INS-' || item.liquid
WHERE item.profile IS NOT NULL;
INSERT INTO fill_links
SELECT item.id, material.id, item.pipe_metres, 'fixed', 2,
  'קו גז. הערכת ברירת מחדל של ' || item.pipe_metres || ' מ׳ להתקנה טיפוסית; לעדכן לפי מדידה.'
FROM fill_items item JOIN materials material ON material.code = 'PIPE-INS-' || item.gas
WHERE item.profile IS NOT NULL;

-- Drain hose.
INSERT INTO fill_links
SELECT item.id, material.id,
  CASE WHEN item.profile IN ('split_floor', 'vrf_floor') THEN 2 ELSE 3 END, 'fixed', 3,
  'ניקוז עד נקודת הניקוז הקרובה; הערכה.'
FROM fill_items item JOIN materials material ON material.code = 'DRAIN-HOSE-5-8'
WHERE item.profile IS NOT NULL;

-- Interconnect cable: five-core for splits and multi, shielded for VRF.
INSERT INTO fill_links
SELECT item.id, material.id,
  CASE WHEN item.profile LIKE 'vrf%' THEN 6
       WHEN item.profile IN ('split_wall', 'split_floor') THEN 5
       ELSE 6 END, 'fixed', 4,
  'אורך הצנרת ועוד מטר לחיבורים; הערכה.'
FROM fill_items item
JOIN materials material ON material.code =
  CASE WHEN item.profile LIKE 'vrf%' THEN 'CABLE-SHIELD-2X18' ELSE 'CABLE-AC-5C' END
WHERE item.profile IS NOT NULL;

-- PVC tape for wrapping the pipe bundle.
INSERT INTO fill_links
SELECT item.id, part.material_id, 1, 'fixed', part.slot, 'גליל אחד לעטיפת צרור הצנרת.'
FROM fill_items item JOIN fill_parts part ON part.key = 'tape'
WHERE item.profile IS NOT NULL OR item.kind = 'header';

-- Ceiling hanging hardware for cassette, ducted and air handling units.
INSERT INTO fill_links
SELECT item.id, part.material_id,
  CASE part.key WHEN 'rods' THEN 4 ELSE 8 END, 'fixed', part.slot,
  CASE part.key WHEN 'rods' THEN 'ארבע נקודות תלייה.' ELSE 'שניים לכל מוט תלייה.' END
FROM fill_items item JOIN fill_parts part ON part.key IN ('rods', 'nuts', 'washers')
WHERE item.profile IN ('split_ceiling', 'split_ducted', 'vrf_ceiling', 'vrf_ducted', 'vrf_air_handler');

-- Wall and ceiling anchors.
INSERT INTO fill_links
SELECT item.id, part.material_id,
  CASE WHEN item.profile IN ('split_wall', 'vrf_wall') THEN 6
       WHEN item.kind = 'control' THEN 2
       ELSE 4 END, 'fixed', part.slot,
  'עיגון פלטת התלייה או נקודות התלייה; הערכה.'
FROM fill_items item JOIN fill_parts part ON part.key = 'anchors'
WHERE item.profile IS NOT NULL OR item.kind = 'control';

-- Flexible duct for ducted units with low or medium static pressure.
INSERT INTO fill_links
SELECT item.id, material.id, 6, 'fixed', 10,
  'שני פתחי אספקה של כ-3 מ׳ כל אחד; לעדכן לפי תוכנית.'
FROM fill_items item JOIN materials material ON material.code = 'FLEX-DUCT-8-INS'
WHERE item.profile IN ('split_ducted', 'vrf_ducted');

-- Outdoor mounting: split units, multi outdoor units and outdoor reinstallation, sized by capacity.
INSERT INTO fill_links
SELECT item.id, part.material_id, 1, 'fixed', part.slot, 'מתקן תלייה או הצבה למעבה לפי גודל.'
FROM fill_items item
JOIN fill_parts part ON part.key = CASE
  WHEN item.kind IN ('unit', 'install_service') AND coalesce(item.btu, 18000) <= 13000 THEN 'bracket_standard'
  WHEN item.kind IN ('unit', 'install_service') AND coalesce(item.btu, 18000) <= 26000 THEN 'bracket_large'
  WHEN item.kind IN ('unit', 'install_service') AND coalesce(item.btu, 18000) <= 36000 THEN 'bracket_extra_large'
  WHEN item.kind IN ('unit', 'install_service') THEN 'feet'
  WHEN item.kind = 'outdoor' AND item.system = 'MULTI' AND coalesce(item.btu, 30000) <= 26000 THEN 'bracket_large'
  WHEN item.kind = 'outdoor' AND item.system = 'MULTI' AND coalesce(item.btu, 30000) <= 42000 THEN 'bracket_extra_large'
  WHEN item.kind = 'outdoor' AND item.variant = 'מיני VRF' AND coalesce(item.btu, 60000) <= 55000 THEN 'bracket_extra_large'
  WHEN item.kind = 'outdoor' THEN 'feet'
END
WHERE (item.kind = 'unit' AND item.profile IS NOT NULL) OR item.kind = 'outdoor'
   OR (item.kind = 'install_service' AND item.description ~ '(מזגן קיים|מעבה)');

INSERT INTO fill_links
SELECT item.id, part.material_id, 1, 'fixed', part.slot, 'סט בולמי רעידות למעבה.'
FROM fill_items item JOIN fill_parts part ON part.key = 'damper'
WHERE (item.kind = 'unit' AND item.profile IS NOT NULL) OR item.kind = 'outdoor'
   OR (item.kind = 'install_service' AND item.description ~ '(מזגן קיים|מעבה)');

-- Outdoor power cable and central controller cabling depend on the site route.
INSERT INTO fill_links
SELECT item.id, material.id, NULL, 'project_measurement', 13, 'אורך לפי תוואי בפרויקט.'
FROM fill_items item
JOIN materials material ON material.code = CASE
  WHEN coalesce(item.btu, 100000) <= 60000 THEN 'CABLE-N2XY-5X2.5'
  WHEN coalesce(item.btu, 100000) <= 170000 THEN 'CABLE-N2XY-5X6'
  ELSE 'CABLE-N2XY-5X10'
END
WHERE item.kind = 'outdoor' AND item.system = 'VRF';

INSERT INTO fill_links
SELECT item.id, material.id, CASE WHEN item.kind = 'control' THEN 10 END,
  CASE WHEN item.kind = 'control' THEN 'fixed' ELSE 'project_measurement' END, 4,
  CASE WHEN item.kind = 'control' THEN 'כבל לבקר קיר עד היחידה; הערכה.' ELSE 'אורך לפי תוואי בפרויקט.' END
FROM fill_items item JOIN materials material ON material.code = 'CABLE-SHIELD-2X18'
WHERE item.kind IN ('control', 'central');

-- Per-metre piping services: one metre of a typical pair, drain and cable.
INSERT INTO fill_links
SELECT item.id, material.id, 1, 'fixed', part.slot, part.note
FROM fill_items item
CROSS JOIN (VALUES
  (1, 'PIPE-INS-1-4', 'מטר קו נוזל טיפוסי; לעדכן קוטר לפי היחידה.'),
  (2, 'PIPE-INS-1-2', 'מטר קו גז טיפוסי; לעדכן קוטר לפי היחידה.'),
  (3, 'DRAIN-HOSE-5-8', 'מטר ניקוז.'),
  (4, 'CABLE-AC-5C', 'מטר כבל חיבור.')
) AS part(slot, code, note)
JOIN materials material ON material.code = part.code
WHERE item.kind = 'pipe_service';

INSERT INTO catalogue_item_materials
  (catalogue_item_id, material_id, quantity_per_item, basis, display_order, notes)
SELECT catalogue_item_id, material_id, quantity, basis,
  row_number() OVER (PARTITION BY catalogue_item_id ORDER BY slot) - 1, notes
FROM (
  SELECT DISTINCT ON (catalogue_item_id, material_id) *
  FROM fill_links
  ORDER BY catalogue_item_id, material_id, slot
) unique_links
ON CONFLICT (catalogue_item_id, material_id) DO NOTHING;

INSERT INTO catalogue_item_material_revisions (catalogue_item_id, revision, lines)
SELECT item.id,
  coalesce((SELECT max(revision) FROM catalogue_item_material_revisions r
            WHERE r.catalogue_item_id = item.id), 0) + 1,
  jsonb_agg(jsonb_build_object(
    'materialId', material.id, 'code', material.code, 'name', material.name,
    'category', material.category, 'specification', material.specification,
    'unit', material.unit, 'status', material.status,
    'quantityPerItem', link.quantity_per_item, 'basis', link.basis,
    'displayOrder', link.display_order, 'notes', link.notes
  ) ORDER BY link.display_order)
FROM fill_items item
JOIN catalogue_item_materials link ON link.catalogue_item_id = item.id
JOIN materials material ON material.id = link.material_id
GROUP BY item.id;

COMMIT;
