import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseCsv, buildReviewedMigration } from './reviewed-differences.mjs';

// node scripts/catalogue-prototype/apply-reviewed-differences.mjs <reviewed-csv-dir> <out.sql>
// <dir> holds price-differences.csv, description-differences.csv and missing-equipment.csv as written by
// report-differences.mjs, with an extra "apply" column filled in by a person (and role / system_type /
// equipment_types for equipment). Missing files are skipped. Nothing touches a database; the output is a migration.
const [dir, out] = process.argv.slice(2);
if (!dir || !out) {
  console.error(
    'usage: apply-reviewed-differences.mjs <reviewed-csv-dir> <out.sql>',
  );
  process.exit(1);
}
const load = (name) =>
  existsSync(`${dir}/${name}`)
    ? parseCsv(readFileSync(`${dir}/${name}`, 'utf8'))
    : [];
const result = buildReviewedMigration({
  prices: load('price-differences.csv'),
  descriptions: load('description-differences.csv'),
  equipment: load('missing-equipment.csv'),
});
if (result.problems.length) {
  console.error(result.problems.join('\n'));
  process.exit(2);
}
writeFileSync(out, result.sql);
console.log(JSON.stringify({ statements: result.count }));
