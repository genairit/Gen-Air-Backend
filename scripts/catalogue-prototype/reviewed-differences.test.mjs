import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, buildReviewedMigration } from './reviewed-differences.mjs';

test('parses quoted cells, doubled quotes and a BOM', () => {
  const rows = parseCsv('﻿"sku","description"\n"A-1","מזגן ""חכם"", 12"\n');
  assert.deepEqual(rows, [{ sku: 'A-1', description: 'מזגן "חכם", 12' }]);
});

test('only rows a person marked are applied, and every update is guarded', () => {
  const { sql, count, problems } = buildReviewedMigration({
    prices: [
      { sku: 'P1', live_price: '100', prototype_price: '120', apply: 'כן' },
      { sku: 'P2', live_price: '5', prototype_price: '6', apply: '' },
    ],
    descriptions: [
      {
        sku: "D'1",
        live_description: 'old',
        prototype_description: 'new',
        apply: 'yes',
      },
    ],
  });
  assert.equal(count, 2);
  assert.deepEqual(problems, []);
  assert.match(sql, /sku = 'P1'.*AND price = 100/s);
  assert.doesNotMatch(sql, /P2/);
  assert.match(sql, /sku = 'D''1'/);
  assert.match(sql, /catalogue_item_changes/);
});

test('equipment needs a valid role and system, otherwise it is reported', () => {
  const bad = buildReviewedMigration({
    equipment: [
      { sku: 'E1', description: 'x', price: '10', role: 'wizard', apply: 'x' },
    ],
  });
  assert.equal(bad.count, 0);
  assert.equal(bad.problems.length, 1);
  const good = buildReviewedMigration({
    equipment: [
      {
        sku: 'E2',
        description: 'מעבה',
        price: '10',
        role: 'outdoor',
        system_type: 'VRF',
        equipment_types: 'a|b',
        apply: 'x',
      },
    ],
  });
  assert.match(good.sql, /'outdoor'/);
  assert.match(good.sql, /\["a","b"\]/);
});
