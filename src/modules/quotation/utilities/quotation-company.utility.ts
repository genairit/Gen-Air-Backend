import { QUOTATION_PDF_COMPANY } from '../constants/quotation-pdf.constant';

export interface IQuotationCompany {
  name: string;
  city: string;
  email: string;
  phone: string;
  address: string;
  vatFileNumber: string;
  businessNumber: string;
}

const text = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

/** The company block of a quote: what an admin saved in settings, field by field over the built-in defaults. */
export const resolveQuotationCompany = (stored: unknown): IQuotationCompany => {
  const settings =
    stored && typeof stored === 'object'
      ? (stored as Record<string, unknown>)
      : {};
  const vat = text(settings.vat);

  return {
    name: text(settings.name) || QUOTATION_PDF_COMPANY.name,
    address: text(settings.street) || QUOTATION_PDF_COMPANY.address,
    city: text(settings.city) || QUOTATION_PDF_COMPANY.city,
    email: text(settings.email) || QUOTATION_PDF_COMPANY.email,
    phone: text(settings.phone) || QUOTATION_PDF_COMPANY.phone,
    businessNumber: vat || QUOTATION_PDF_COMPANY.businessNumber,
    vatFileNumber: vat || QUOTATION_PDF_COMPANY.vatFileNumber,
  };
};
