import {
  defaultSaleType,
  salePaymentLines,
} from './quotation-sale-type.utility';

import { SALE_CANCEL_CLAUSE } from '../constants/sale-type-payment.constant';

describe('defaultSaleType', () => {
  it('keeps what the customer was last quoted with', () => {
    expect(
      defaultSaleType({
        lastSaleType: 'monthly',
        clientKind: 'contractor',
        isBuildingProject: true,
      }),
    ).toBe('monthly');
  });

  it('falls back by customer kind, then building, then private', () => {
    const base = { lastSaleType: null, isBuildingProject: false };
    expect(defaultSaleType({ ...base, clientKind: 'contractor' })).toBe(
      'contractor',
    );
    expect(
      defaultSaleType({ ...base, clientKind: null, isBuildingProject: true }),
    ).toBe('building');
    expect(defaultSaleType({ ...base, clientKind: null })).toBe('private');
  });

  it('ignores a stored value that is not a sale type', () => {
    expect(
      defaultSaleType({
        lastSaleType: 'old',
        clientKind: null,
        isBuildingProject: false,
      }),
    ).toBe('private');
  });
});

describe('salePaymentLines', () => {
  it('prints the sale type paragraph line by line', () => {
    const lines = salePaymentLines('large');
    expect(lines.length).toBeGreaterThan(3);
    expect(lines[0]).toContain('בהעברה בנקאית');
  });

  it('adds the cancellation clause only where the sale type has it', () => {
    expect(salePaymentLines('building').at(-1)).toBe(SALE_CANCEL_CLAUSE);
    expect(salePaymentLines('private')).not.toContain(SALE_CANCEL_CLAUSE);
  });

  it('prints nothing for no sale type or one without a paragraph', () => {
    expect(salePaymentLines(null)).toEqual([]);
    expect(salePaymentLines('service')).toEqual([]);
  });
});
