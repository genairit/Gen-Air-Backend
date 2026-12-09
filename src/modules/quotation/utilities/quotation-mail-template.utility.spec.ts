import { renderQuotationMail } from './quotation-mail-template.utility';

const variables = {
  לקוח: 'דנה',
  מספר: '2612-000001',
  פרויקט: 'בניין 5',
  סכום: '₪1,000',
  חתימה: 'יוסי',
};

describe('renderQuotationMail', () => {
  it('uses the built-in wording when no template is saved', () => {
    const mail = renderQuotationMail(null, variables, false);
    expect(mail.subject).toBe('הצעת מחיר מיזוג אוויר | בניין 5');
    expect(mail.text).toContain('שלום דנה');
    expect(mail.text).toContain('2612-000001');
    expect(mail.text.endsWith('יוסי')).toBe(true);
  });

  it('uses the saved template and drops unknown or empty placeholders', () => {
    const mail = renderQuotationMail(
      {
        quoteEmailSubject: 'להצעה {מספר}{אחר}',
        quoteEmail: 'היי {לקוח} {סכום}',
      },
      variables,
      false,
    );
    expect(mail.subject).toBe('להצעה 2612-000001');
    expect(mail.text).toBe('היי דנה ₪1,000');
  });

  it('calls an order an order, and escapes the html body', () => {
    const mail = renderQuotationMail(
      { quoteEmail: 'הצעת מחיר <b>{לקוח}</b>' },
      variables,
      true,
    );
    expect(mail.text).toBe('הזמנה <b>דנה</b>');
    expect(mail.html).toContain('&lt;b&gt;');
  });
});
