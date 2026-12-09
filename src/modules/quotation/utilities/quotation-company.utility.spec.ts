import { resolveQuotationCompany } from './quotation-company.utility';

describe('resolveQuotationCompany', () => {
  it('uses the built-in company when nothing is saved', () => {
    expect(resolveQuotationCompany(null).name).toBe('ג׳נאייר מיזוג אוויר בע״מ');
  });

  it('overlays only the fields an admin filled in', () => {
    const company = resolveQuotationCompany({
      name: ' חברה חדשה ',
      phone: '03-1112222',
      email: '  ',
      vat: '123456789',
    });
    expect(company).toMatchObject({
      name: 'חברה חדשה',
      phone: '03-1112222',
      email: 'office@genair.co.il',
      businessNumber: '123456789',
      vatFileNumber: '123456789',
    });
  });
});
