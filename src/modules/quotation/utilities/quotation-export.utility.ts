import { quotationLineUnitPrice } from './quotation-line-price.utility';
import type { IQuotationDetailView } from '../interfaces/quotation-document.interface';

const UNSAFE_FILE_CHARACTERS = /[\\/:*?"<>|]/g;
const WHITESPACE = /\s+/g;
const DEFAULT_SYSTEM = 'מיזוג אוויר';
const DOCUMENT_KIND = 'הצעת מחיר';
const MAX_FILE_LENGTH = 150;

export type TQuotationSheetRow = Array<string | number>;

export const fileSafe = (text: string | null | undefined): string =>
  String(text ?? '')
    .replace(UNSAFE_FILE_CHARACTERS, ' ')
    .replace(WHITESPACE, ' ')
    .trim();

/** "הצעת מחיר - <system / brand> - <customer> - <project>", the prototype's file-name pattern. */
export const quotationFileName = (
  quotation: Pick<IQuotationDetailView, 'brands' | 'primaryProject'>,
  customerName: string,
  extension: string,
): string => {
  const system = quotation.brands.filter(Boolean).join(' + ') || DEFAULT_SYSTEM;
  const project = quotation.primaryProject?.name ?? '';
  const parts = [DOCUMENT_KIND, system, customerName, project]
    .map(fileSafe)
    .filter(Boolean);

  return `${parts.join(' - ').slice(0, MAX_FILE_LENGTH)}.${extension}`;
};

const toNumber = (value: string | number): number => Number(value) || 0;

/** "מע"מ 18%" like the prototype; plain "מע"מ" when the rate is not on the view. */
const vatLabel = (rate: string | number | undefined): string => {
  const percent = Math.round(toNumber(rate ?? 0) * 10000) / 100;

  return percent > 0 ? `מע"מ ${percent}%` : 'מע"מ';
};

/** The rows of a quotation sheet: heading, line table and totals; shared by the Excel and TSV exports. */
export const quotationRows = (
  quotation: IQuotationDetailView,
  customerName: string,
  companyName = '',
): TQuotationSheetRow[] => {
  const rows: TQuotationSheetRow[] = [
    ...(companyName ? [[companyName]] : []),
    [`${DOCUMENT_KIND} ${quotation.number}`],
    ['תאריך', quotation.date],
    ['לכבוד', customerName],
    ['פרויקט', quotation.primaryProject?.name ?? ''],
    [],
    ['מק"ט', 'תיאור', 'כמות', 'יחידה', 'מחיר', 'סה"כ'],
  ];
  quotation.sections.forEach((section) => {
    rows.push([section.title]);
    section.items.forEach((item) => {
      const quantity = toNumber(item.quantity);
      const price = toNumber(
        quotationLineUnitPrice(item, quotation.developerPercent ?? '0'),
      );
      rows.push([
        item.sku,
        item.location
          ? `${item.location} – ${item.description}`
          : item.description,
        quantity,
        item.unit,
        price,
        Math.round(quantity * price * 100) / 100,
      ]);
    });
  });
  const { totals } = quotation;
  rows.push([], ['', 'סכום ביניים', '', '', '', toNumber(totals.subtotal)]);
  if (toNumber(totals.discount)) {
    rows.push(['', 'הנחה', '', '', '', -toNumber(totals.discount)]);
  }
  rows.push(
    ['', 'לפני מע"מ', '', '', '', toNumber(totals.pretax)],
    ['', vatLabel(quotation.vatRate), '', '', '', toNumber(totals.vat)],
    ['', 'סה"כ', '', '', '', toNumber(totals.total)],
  );

  return rows;
};

const TSV_UNSAFE = /[\t\r\n]+/g;

export const toTsv = (rows: TQuotationSheetRow[]): string =>
  rows
    .map((row) =>
      row.map((cell) => String(cell).replace(TSV_UNSAFE, ' ')).join('\t'),
    )
    .join('\n');
