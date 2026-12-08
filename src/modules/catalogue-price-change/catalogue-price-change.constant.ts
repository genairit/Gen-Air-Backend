export const PRICE_ROUNDING = ['shekel', 'ten', 'none'] as const;

export const PRICE_CHANGE_LIMITS = {
  MAX_PERCENT: 80,
  EXAMPLES: 5,
  LOG_SIZE: 50,
  SUMMARY_LENGTH: 500,
} as const;

const TEN = 10;
const CENT = 100;

export const roundPrice = (
  value: number,
  rounding: (typeof PRICE_ROUNDING)[number],
): number => {
  if (rounding === 'shekel') {
    return Math.round(value);
  }
  if (rounding === 'ten') {
    return Math.round(value / TEN) * TEN;
  }

  return Math.round(value * CENT) / CENT;
};

export const ROUNDING_LABELS = {
  shekel: 'לשקל שלם',
  ten: 'ל־10 ש"ח',
  none: 'בלי עיגול',
} as const;
