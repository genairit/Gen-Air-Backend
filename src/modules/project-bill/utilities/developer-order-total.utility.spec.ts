import {
  sumDeveloperOrders,
  summarizeAgreedPrices,
} from './developer-order-total.utility';

describe('sumDeveloperOrders', () => {
  it('returns null when the building has no developer orders', () => {
    expect(sumDeveloperOrders([])).toBeNull();
  });

  it('adds the main order and the additional orders', () => {
    expect(
      sumDeveloperOrders([{ amount: '3300000' }, { amount: '125000.50' }]),
    ).toBe(3425000.5);
  });
});

describe('summarizeAgreedPrices', () => {
  const row = { apartmentCount: 57, pricedApartmentCount: 54, sum: '3030339' };

  it('reports how far the agreed prices are from the order total', () => {
    expect(summarizeAgreedPrices(row, 3300000)).toEqual({
      ...row,
      sum: 3030339,
      difference: 269661,
    });
  });

  it('leaves the difference empty when the building has no order total', () => {
    expect(summarizeAgreedPrices(row, null).difference).toBeNull();
  });

  it('treats a building without agreed prices as a zero sum', () => {
    const empty = { apartmentCount: 3, pricedApartmentCount: 0, sum: null };

    expect(summarizeAgreedPrices(empty, 100)).toEqual({
      ...empty,
      sum: 0,
      difference: 100,
    });
  });
});
