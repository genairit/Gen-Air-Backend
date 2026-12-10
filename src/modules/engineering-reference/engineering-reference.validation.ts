import { ENGINEERING_REFERENCE_KEYS as KEYS } from './engineering-reference.constant';

type TRecord = { [key: string]: unknown };

const isRecord = (value: unknown): value is TRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
const isMoney = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isTextList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(isText);

const COMBO = /^\d+(\+\d+)*$/;

const pipeLimits = (data: unknown): string | null => {
  if (!Array.isArray(data) || !data.length) {
    return 'צריך רשימת דגמים';
  }
  for (const row of data) {
    if (!isRecord(row) || !isText(row.brand) || !isText(row.series)) {
      return 'לכל דגם חובה חברה וסדרה';
    }
    if (row.codes !== undefined && !isTextList(row.codes)) {
      return `הדגם ${String(row.series)}: codes חייב להיות רשימת טקסטים`;
    }
    if (isText(row.match)) {
      try {
        new RegExp(row.match, 'i');
      } catch {
        return `הדגם ${row.series}: ביטוי ההתאמה לא תקין`;
      }
    }
    for (const field of [
      'maxLen',
      'maxTotal',
      'maxHeight',
      'maxHeightOutdoorBelow',
      'maxHeightIndoor',
      'precharge',
    ]) {
      const value = row[field];
      if (value !== null && value !== undefined && !isMoney(value)) {
        return `הדגם ${row.series}: ${field} חייב להיות מספר`;
      }
    }
  }

  return null;
};

const connectionTables = (data: unknown): string | null => {
  if (!isRecord(data) || !isRecord(data.combos)) {
    return 'חסרות טבלאות שילובים';
  }
  for (const [table, value] of Object.entries(data.combos)) {
    if (!isText(value)) {
      return `הטבלה ${table} חייבת להיות טקסט של שילובים מופרדים ברווח`;
    }
    const bad = value
      .split(' ')
      .filter(Boolean)
      .find((combo) => !COMBO.test(combo));
    if (bad) {
      return `הטבלה ${table}: שילוב לא תקין "${bad}" (למשל 16+12+12)`;
    }
  }
  if (!isRecord(data.names) || !isTextList(data.order)) {
    return 'חסרים שמות או סדר טבלאות';
  }
  if (!isRecord(data.brands)) {
    return 'חסרה רשימת חברות';
  }

  return null;
};

const priceLines = (lines: unknown): string | null => {
  if (!Array.isArray(lines)) {
    return 'צריך רשימת שורות';
  }
  for (const line of lines) {
    if (
      !Array.isArray(line) ||
      line.length < 4 ||
      !isText(line[0]) ||
      !isText(line[1]) ||
      !isText(line[2]) ||
      !isMoney(line[3])
    ) {
      return 'כל שורה: מק״ט, תיאור, יחידה ומחיר (מספר חיובי)';
    }
  }

  return null;
};

const tamaPrices = (data: unknown): string | null => {
  if (!isRecord(data) || !isText(data.title) || !isText(data.note)) {
    return 'חסרים כותרת או הערה';
  }

  return priceLines(data.lines);
};

const drillingPrices = (data: unknown): string | null => {
  if (
    !isRecord(data) ||
    !isText(data.note) ||
    !isTextList(data.depths) ||
    !isRecord(data.prices)
  ) {
    return 'חסרים הערה, עומקים או מחירים';
  }
  const depths = data.depths.length;
  for (const [diameter, prices] of Object.entries(data.prices)) {
    if (
      !/^\d+$/.test(diameter) ||
      !Array.isArray(prices) ||
      prices.length !== depths ||
      !prices.every(isMoney)
    ) {
      return `קוטר ${diameter}: צריך מחיר אחד לכל עומק (${depths})`;
    }
  }

  return null;
};

const repairPrices = (data: unknown): string | null => {
  if (!isRecord(data) || !isText(data.note) || !isRecord(data.condensers)) {
    return 'חסרים הערה או מחירי מעבים';
  }
  for (const [kind, row] of Object.entries(data.condensers)) {
    if (!Array.isArray(row) || !isText(row[0]) || !isMoney(row[1])) {
      return `מעבה ${kind}: תיאור ומחיר`;
    }
  }
  if (
    !Array.isArray(data.indoor) ||
    !data.indoor.every(
      (row: unknown) => Array.isArray(row) && isText(row[0]) && isText(row[1]),
    )
  ) {
    return 'מאיידים: מק״ט ותיאור לכל שורה';
  }

  return null;
};

const heatingTemplate = (data: unknown): string | null => {
  if (
    !isRecord(data) ||
    !isText(data.title) ||
    !isText(data.total) ||
    !isText(data.note) ||
    !Array.isArray(data.lines) ||
    !data.lines.every((line: unknown) => Array.isArray(line) && isText(line[0]))
  ) {
    return 'חסרים כותרת, שורות, סיכום או הערות';
  }

  return null;
};

const VALIDATORS: { [key: string]: (data: unknown) => string | null } = {
  [KEYS.PIPE_LIMITS]: pipeLimits,
  [KEYS.CONNECTION_TABLES]: connectionTables,
  [KEYS.TAMA_PRICES]: tamaPrices,
  [KEYS.DRILLING_PRICES]: drillingPrices,
  [KEYS.REPAIR_PRICES]: repairPrices,
  [KEYS.HEATING_TEMPLATE]: heatingTemplate,
};

/** Returns a Hebrew reason when the dataset has the wrong shape, otherwise null. */
export const validateEngineeringReference = (
  key: string,
  data: unknown,
): string | null => {
  const validate = VALIDATORS[key];

  return validate ? validate(data) : 'מערך לא מוכר';
};
