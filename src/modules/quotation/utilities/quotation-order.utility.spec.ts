import { orderPaymentStages } from './quotation-order.utility';

describe('orderPaymentStages', () => {
  it('splits a staged sale type into its percentages', () => {
    const stages = orderPaymentStages('large', '1000');
    expect(stages.map((stage) => stage.pct)).toEqual([30, 60, 10]);
    expect(stages.map((stage) => stage.amount)).toEqual(['300', '600', '100']);
  });

  it('is one full payment when the terms have no stages', () => {
    expect(orderPaymentStages('private', '1234.5')).toEqual([
      { pct: 100, text: 'מלוא התמורה עם אישור ההזמנה', amount: '1234.5' },
    ]);
    expect(orderPaymentStages(null, '10')).toHaveLength(1);
  });
});
