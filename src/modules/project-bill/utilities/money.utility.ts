export const CENTS_PER_UNIT = 100;

export const toCents = (amount: string | null): number =>
  Math.round(Number(amount ?? 0) * CENTS_PER_UNIT);

export const subtractAmounts = (
  minuend: number,
  subtrahend: string | null,
): number =>
  (Math.round(minuend * CENTS_PER_UNIT) - toCents(subtrahend)) / CENTS_PER_UNIT;

export const sumAmounts = (amounts: (string | null)[]): number =>
  amounts.reduce((total, amount) => total + toCents(amount), 0) /
  CENTS_PER_UNIT;
