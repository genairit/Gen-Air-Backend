export interface IQuotationTerms {
  general: string[];
  payment: string[];
  delivery: string[];
  warranty: string[];
  additional: string[];
  [key: string]: string[] | string;
}

const HEADINGS: Record<
  string,
  keyof Pick<
    IQuotationTerms,
    'general' | 'payment' | 'delivery' | 'warranty' | 'additional'
  >
> = {
  'תנאים כלליים': 'general',
  'תנאי תשלום': 'payment',
  מסירה: 'delivery',
  אחריות: 'warranty',
  'תנאים נוספים': 'additional',
};

/**
 * The standard terms an admin saved in settings (prototype `quoteTerms`): blocks separated by a blank line, the first
 * line of a block is its title. A block with a known title replaces that section of the built-in terms, any other block
 * is added under "תנאים נוספים". Empty text keeps the built-in terms.
 */
export const termsFromSettings = <T extends IQuotationTerms>(
  stored: unknown,
  defaults: T,
): T => {
  const text = typeof stored === 'string' ? stored.trim() : '';
  if (!text) {
    return defaults;
  }
  const result: T = { ...defaults };
  const extra: string[] = [];
  for (const block of text.split(/\n\s*\n/)) {
    const [heading, ...rest] = block
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '');
    if (!heading) {
      continue;
    }
    const section = HEADINGS[heading];
    if (section) {
      if (rest.length > 0) {
        (result[section] as string[]) = rest;
      }
    } else {
      extra.push(heading, ...rest);
    }
  }
  if (extra.length > 0) {
    result.additional = [...result.additional, ...extra];
  }

  return result;
};
