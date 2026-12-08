import { classifyRow, isInternalLine } from './classify.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

// READ-ONLY comparison of the prototype price list with the live catalogue. Writes CSV files for a person to review;
// it never changes the database.
//   DATABASE_URL=... node scripts/catalogue-prototype/report-differences.mjs <items.json> <out-dir>
//   node scripts/catalogue-prototype/report-differences.mjs <items.json> <out-dir> --catalogue-json <rows.json>
// <rows.json> is an array of { sku, description, price, status } (for runs without database access).

const args = process.argv.slice(2);
const [itemsPath, outDir] = args;
const jsonFlag = args.indexOf('--catalogue-json');
if (!itemsPath || !outDir) {
  console.error(
    'usage: report-differences.mjs <items.json> <out-dir> [--catalogue-json <rows.json>]',
  );
  process.exit(1);
}

const loadCatalogue = async () => {
  if (jsonFlag !== -1)
    return JSON.parse(readFileSync(args[jsonFlag + 1], 'utf8'));
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const { rows } = await client.query(
      'SELECT sku, description, price::float AS price, status FROM public.catalogue_items WHERE deleted_at IS NULL',
    );
    await client.query('ROLLBACK');
    return rows;
  } finally {
    await client.end();
  }
};

const csvCell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
const toCsv = (header, rows) =>
  `﻿${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n')}\n`;

const live = new Map();
for (const row of await loadCatalogue()) {
  if (!live.has(row.sku)) live.set(row.sku, row);
}

const missingEquipment = [];
const missingProducts = [];
const priceDiffs = [];
const descriptionDiffs = [];
const seen = new Set();

for (const raw of JSON.parse(readFileSync(itemsPath, 'utf8'))) {
  const [rawSku, , param, unit, rawPrice] = raw;
  const sku = String(rawSku).trim();
  if (!sku || isInternalLine(sku) || seen.has(sku)) continue;
  seen.add(sku);
  const { description, isEquipment, brand } = classifyRow(raw);
  const price = Number(rawPrice) || 0;
  const existing = live.get(sku);
  if (!existing) {
    (isEquipment ? missingEquipment : missingProducts).push([
      sku,
      description,
      param,
      unit,
      price,
      brand,
    ]);
    continue;
  }
  if (Math.abs(Number(existing.price) - price) > 0.005) {
    priceDiffs.push([sku, description, existing.price, price, existing.status]);
  }
  if (String(existing.description).trim() !== description) {
    descriptionDiffs.push([sku, existing.description, description]);
  }
}

mkdirSync(outDir, { recursive: true });
const write = (name, header, rows) =>
  writeFileSync(`${outDir}/${name}`, toCsv(header, rows));
write(
  'missing-equipment.csv',
  ['sku', 'description', 'param', 'unit', 'price', 'brand'],
  missingEquipment,
);
write(
  'missing-products.csv',
  ['sku', 'description', 'param', 'unit', 'price', 'brand'],
  missingProducts,
);
write(
  'price-differences.csv',
  ['sku', 'description', 'live_price', 'prototype_price', 'live_status'],
  priceDiffs,
);
write(
  'description-differences.csv',
  ['sku', 'live_description', 'prototype_description'],
  descriptionDiffs,
);
console.log(
  JSON.stringify({
    liveRows: live.size,
    missingEquipment: missingEquipment.length,
    missingProducts: missingProducts.length,
    priceDifferences: priceDiffs.length,
    descriptionDifferences: descriptionDiffs.length,
  }),
);
