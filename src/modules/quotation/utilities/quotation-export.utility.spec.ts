import {
  toTsv,
  fileSafe,
  quotationRows,
  quotationFileName,
} from './quotation-export.utility';

import type { IQuotationDetailView } from '../interfaces/quotation-document.interface';

const quotation = {
  number: '2612-000101',
  date: '2026-12-08',
  brands: ['LG', 'אלקטרה'],
  primaryProject: { name: 'המתלה 4: בניין א' },
  totals: {
    subtotal: '1000',
    discount: '100',
    pretax: '900',
    vat: '162',
    total: '1062',
  },
  sections: [
    {
      title: 'קומה 1',
      items: [
        {
          sku: 'A1',
          location: 'סלון',
          description: 'מאייד\tקסטה',
          quantity: '2',
          quotedPrice: '500',
          unit: 'יח',
        },
      ],
    },
  ],
} as unknown as IQuotationDetailView;

describe('quotation export', () => {
  it('names the file like the prototype and strips unsafe characters', () => {
    expect(fileSafe('a/b:c  "d"')).toBe('a b c d');
    expect(quotationFileName(quotation, 'אלון בנייה', 'xlsx')).toBe(
      'הצעת מחיר - LG + אלקטרה - אלון בנייה - המתלה 4 בניין א.xlsx',
    );
    expect(
      quotationFileName(
        { ...quotation, brands: [], primaryProject: null },
        '',
        'tsv',
      ),
    ).toBe('הצעת מחיר - מיזוג אוויר.tsv');
  });

  it('builds heading, section, line and total rows', () => {
    const rows = quotationRows(quotation, 'אלון בנייה');
    expect(rows[0]).toEqual(['הצעת מחיר 2612-000101']);
    expect(rows[5]).toEqual(['מק"ט', 'תיאור', 'כמות', 'יחידה', 'מחיר', 'סה"כ']);
    expect(rows[6]).toEqual(['קומה 1']);
    expect(rows[7]).toEqual(['A1', 'סלון – מאייד\tקסטה', 2, 'יח', 500, 1000]);
    expect(rows.at(-1)).toEqual(['', 'סה"כ', '', '', '', 1062]);
    expect(rows.some((row) => row[1] === 'הנחה' && row[5] === -100)).toBe(true);
  });

  it('starts with the company name and labels the VAT with its rate', () => {
    const rows = quotationRows(
      { ...quotation, vatRate: '0.18' } as IQuotationDetailView,
      'אלון',
      'אוויר גיל בע"מ',
    );
    expect(rows[0]).toEqual(['אוויר גיל בע"מ']);
    expect(rows[1]).toEqual(['הצעת מחיר 2612-000101']);
    expect(rows.some((row) => row[1] === 'מע"מ 18%')).toBe(true);
  });

  it('keeps tabs and line breaks out of the tab separated text', () => {
    const text = toTsv(quotationRows(quotation, 'אלון'));
    expect(text.split('\n')[7]).toBe('A1\tסלון – מאייד קסטה\t2\tיח\t500\t1000');
  });
});
