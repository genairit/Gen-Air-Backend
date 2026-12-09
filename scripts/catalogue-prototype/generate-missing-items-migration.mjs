import { readFileSync, writeFileSync } from 'node:fs';
import { classifyRow, isInternalLine } from './classify.mjs';

// Generates migrations/<name>.sql from the prototype price list (items.json).
//   node scripts/catalogue-prototype/generate-missing-items-migration.mjs <items.json> <out.sql>
// The migration only INSERTS products whose SKU does not exist yet (any status, deleted or not), so it is safe to
// run on any database and never changes a price or description. AC equipment is skipped on purpose: its role,
// system and type need a person (see report-differences.mjs). Prototype-internal lines (REFUND, Discount*) are skipped.

const [itemsPath, outPath] = process.argv.slice(2);
if (!itemsPath || !outPath) {
  console.error(
    'usage: generate-missing-items-migration.mjs <items.json> <out.sql>',
  );
  process.exit(1);
}

const sql = (value) => `'${String(value).replace(/'/g, "''")}'`;
const seen = new Set();
const rows = [];
let skippedEquipment = 0;
let skippedInternal = 0;
let skippedDuplicate = 0;

for (const row of JSON.parse(readFileSync(itemsPath, 'utf8'))) {
  const [rawSku, , , rawUnit, rawPrice] = row;
  const sku = String(rawSku).trim();
  if (!sku || sku.length > 200) continue;
  if (isInternalLine(sku)) {
    skippedInternal += 1;
    continue;
  }
  if (seen.has(sku)) {
    skippedDuplicate += 1;
    continue;
  }
  seen.add(sku);
  const { brand, description, isEquipment, capacityBtu } = classifyRow(row);
  if (isEquipment) {
    skippedEquipment += 1;
    continue;
  }
  const price = Number(rawPrice);
  if (
    !description ||
    description.length > 1000 ||
    !Number.isFinite(price) ||
    price < 0
  )
    continue;
  rows.push(
    `  (${sql(sku)}, ${sql(description)}, ${sql(String(rawUnit || "יח'").slice(0, 40))}, ${price}, ${capacityBtu ?? 'NULL'}, ${sql(brand)})`,
  );
}

const output = `-- Adds the prototype price-list products that are missing from catalogue_items (${rows.length} rows).
-- Insert-only and idempotent: a row is added only when no catalogue row (any status, deleted or not) has the same SKU,
-- so no existing price, description or status changes. Rows are plain products: role 'other', no system type,
-- no equipment types, status 'active'. AC equipment (${skippedEquipment} prototype rows), the REFUND/Discount lines
-- (${skippedInternal}) and duplicate SKUs (${skippedDuplicate}) are NOT imported; equipment needs a person to set its role,
-- system and type. Generated from docs/prototype/items.json by scripts/catalogue-prototype/generate-missing-items-migration.mjs.
-- Apply BEFORE deploying the backend. Safe to run twice.

BEGIN;
SET LOCAL lock_timeout = '10s';

INSERT INTO public.catalogue_items
  (id, sku, description, unit, price, capacity_btu, brand, system_type, equipment_role, equipment_types, status, preference, includes_remote, includes_thermostat)
SELECT gen_random_uuid(), v.sku, v.description, v.unit, v.price, v.capacity_btu, v.brand, NULL, 'other', '[]'::jsonb, 'active', '', false, false
FROM (VALUES
${rows.join(',\n')}
) AS v(sku, description, unit, price, capacity_btu, brand)
WHERE NOT EXISTS (SELECT 1 FROM public.catalogue_items c WHERE c.sku = v.sku);

COMMIT;
`;
writeFileSync(outPath, output);
console.log(
  JSON.stringify({
    inserted: rows.length,
    skippedEquipment,
    skippedInternal,
    skippedDuplicate,
  }),
);
