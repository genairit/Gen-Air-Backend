import { sumDeveloperOrders } from './developer-order-total.utility';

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
