// Turns the CSVs written by report-differences.mjs, after a person has reviewed them, into one additive migration.
// A row is applied only when its "apply" column holds yes / כן / 1 / x. Nothing is applied by default.
//
//   price-differences.csv        + apply            -> UPDATE price (only while the live price is still the one in the report)
//   description-differences.csv  + apply            -> UPDATE description (only while the live description is unchanged)
//   missing-equipment.csv        + apply, role, system_type, equipment_types ('|' separated) -> INSERT the unit
// Every update also writes a row to catalogue_item_changes (actor NULL) so the catalogue change log shows it.

const APPLY = new Set(['yes', 'y', 'כן', '1', 'x', 'true']);
const ROLES = new Set([
  'indoor',
  'outdoor',
  'unit',
  'control',
  'central',
  'header',
  'pipe',
  'other',
]);
const SYSTEMS = new Set(['', 'VRF', 'MULTI', 'SINGLE']);

export const parseCsv = (text) => {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const input = text.replace(/^﻿/, '');
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const [header = [], ...body] = rows.filter((r) => r.some((c) => c !== ''));
  return body.map((r) =>
    Object.fromEntries(header.map((h, i) => [h.trim(), r[i] ?? ''])),
  );
};

const sql = (value) => `'${String(value).replace(/'/g, "''")}'`;
const approved = (row) =>
  APPLY.has(
    String(row.apply ?? '')
      .trim()
      .toLowerCase(),
  );

export const buildReviewedMigration = ({
  prices = [],
  descriptions = [],
  equipment = [],
}) => {
  const statements = [];
  const problems = [];
  for (const row of prices.filter(approved)) {
    const live = Number(row.live_price);
    const next = Number(row.prototype_price);
    if (
      !row.sku ||
      !Number.isFinite(live) ||
      !Number.isFinite(next) ||
      next < 0
    ) {
      problems.push(`price ${row.sku}: bad numbers`);
      continue;
    }
    statements.push(`WITH changed AS (
  UPDATE public.catalogue_items SET price = ${next}, updated_at = now()
   WHERE sku = ${sql(row.sku)} AND deleted_at IS NULL AND price = ${live}
  RETURNING id, sku)
INSERT INTO public.catalogue_item_changes (catalogue_item_id, sku, actor_id, action, changes)
SELECT id, sku, NULL, 'update', jsonb_build_object('price', jsonb_build_object('from', ${live}, 'to', ${next})) FROM changed;`);
  }
  for (const row of descriptions.filter(approved)) {
    const next = String(row.prototype_description ?? '').trim();
    if (!row.sku || !next || next.length > 1000) {
      problems.push(`description ${row.sku}: empty or too long`);
      continue;
    }
    statements.push(`WITH changed AS (
  UPDATE public.catalogue_items SET description = ${sql(next)}, updated_at = now()
   WHERE sku = ${sql(row.sku)} AND deleted_at IS NULL AND description = ${sql(row.live_description)}
  RETURNING id, sku)
INSERT INTO public.catalogue_item_changes (catalogue_item_id, sku, actor_id, action, changes)
SELECT id, sku, NULL, 'update', jsonb_build_object('description', jsonb_build_object('from', ${sql(row.live_description)}, 'to', ${sql(next)})) FROM changed;`);
  }
  for (const row of equipment.filter(approved)) {
    const role = String(row.role ?? '').trim();
    const system = String(row.system_type ?? '').trim();
    const price = Number(row.price);
    if (
      !row.sku ||
      !row.description ||
      !ROLES.has(role) ||
      !SYSTEMS.has(system) ||
      !Number.isFinite(price) ||
      price < 0
    ) {
      problems.push(
        `equipment ${row.sku}: needs sku, description, a valid role (${[...ROLES].join('/')}), system_type (${[...SYSTEMS].filter(Boolean).join('/')} or empty) and price`,
      );
      continue;
    }
    const types = String(row.equipment_types ?? '')
      .split('|')
      .map((t) => t.trim())
      .filter(Boolean);
    statements.push(`INSERT INTO public.catalogue_items
  (id, sku, description, unit, price, capacity_btu, brand, system_type, equipment_role, equipment_types, status, preference, includes_remote, includes_thermostat)
SELECT gen_random_uuid(), ${sql(row.sku)}, ${sql(row.description)}, ${sql(row.unit || "יח'")}, ${price}, ${Number(row.capacity_btu) > 0 ? Number(row.capacity_btu) : 'NULL'}, ${sql(row.brand ?? '')}, ${system ? sql(system) : 'NULL'}, ${sql(role)}, ${sql(JSON.stringify(types))}::jsonb, 'active', '', false, false
WHERE NOT EXISTS (SELECT 1 FROM public.catalogue_items c WHERE c.sku = ${sql(row.sku)});`);
  }
  const sqlText = `-- Reviewed catalogue differences (${statements.length} statements). Generated by scripts/catalogue-prototype/apply-reviewed-differences.mjs.
-- Every change is guarded: a price / description is changed only while it still equals the value in the report.
-- Requires migration 20261217400000 (catalogue_item_changes). Apply BEFORE deploying the backend.

BEGIN;
SET LOCAL lock_timeout = '10s';

${statements.join('\n\n')}

COMMIT;
`;
  return { sql: sqlText, count: statements.length, problems };
};
