import { customerUpdatedText } from './constants/activity-event-text.constant';

describe('customerUpdatedText', () => {
  it('names the changed fields it knows', () => {
    expect(customerUpdatedText({ name: 'x', phone: '1', secret: 'y' })).toBe(
      'פרטי הלקוח עודכנו: שם, טלפון',
    );
  });

  it('falls back to a plain sentence', () => {
    expect(customerUpdatedText({ other: 1 })).toBe('פרטי הלקוח עודכנו');
  });
});
