import { isOptionLine } from './quotation-option-line.utility';

describe('isOptionLine', () => {
  it('is true only for quantity 0 with a positive price', () => {
    expect(isOptionLine('0', '250')).toBe(true);
    expect(isOptionLine(0, '0.0000')).toBe(false);
    expect(isOptionLine('2', '250')).toBe(false);
    expect(isOptionLine('0.0000', '1.5')).toBe(true);
  });
});
