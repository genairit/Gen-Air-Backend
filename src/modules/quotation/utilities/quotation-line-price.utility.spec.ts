import {
  isStandardCredit,
  quotationLineUnitPrice,
} from './quotation-line-price.utility';

const line = (quotedPrice: string, quantity = '1', extra = {}) => ({
  quotedPrice,
  quantity,
  ...extra,
});

describe('quotationLineUnitPrice', () => {
  it('is the entered price when there is no developer', () => {
    expect(quotationLineUnitPrice(line('900'), '0')).toBe('900');
  });

  it('grosses up so the developer share is exactly X% of the final price', () => {
    expect(quotationLineUnitPrice(line('900'), '10')).toBe('1000');
    expect(quotationLineUnitPrice(line('100'), '10')).toBe('111.11');
  });

  it('fixes pipes at 150 only when there is a developer', () => {
    const pipe = line('90', '1', { equipmentRole: 'pipe' });
    expect(quotationLineUnitPrice(pipe, '10')).toBe('150');
    expect(quotationLineUnitPrice(pipe, '0')).toBe('90');
  });

  it('prices a negative quantity at 50% with no developer share', () => {
    const credit = line('400', '-1');
    expect(isStandardCredit(credit)).toBe(true);
    expect(quotationLineUnitPrice(credit, '10')).toBe('200');
  });

  it('leaves the developer credit item and negative prices alone', () => {
    expect(
      quotationLineUnitPrice(line('-500', '1', { sku: 'REFUND' }), '10'),
    ).toBe('-500');
    expect(quotationLineUnitPrice(line('-5'), '10')).toBe('-5');
  });
});

describe('pipe detection', () => {
  it('treats the IN-PI item and a pipe description as a pipe even when the role is other', () => {
    const base = { quantity: '1', quotedPrice: '100', equipmentRole: 'other' };
    expect(
      quotationLineUnitPrice(
        { ...base, sku: 'IN-PI', description: 'גז' },
        '10',
      ),
    ).toBe('150');
    expect(
      quotationLineUnitPrice(
        { ...base, sku: 'X', description: 'הכנות צנרת' },
        '10',
      ),
    ).toBe('150');
    expect(
      quotationLineUnitPrice({ ...base, sku: 'X', description: 'תעלה' }, '10'),
    ).toBe('111.11');
  });
});
