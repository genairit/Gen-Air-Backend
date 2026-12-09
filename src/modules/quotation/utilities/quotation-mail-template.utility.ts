export interface IQuotationMailVariables {
  לקוח: string;
  מספר: string;
  סכום: string;
  חתימה: string;
  פרויקט: string;
}

export interface IRenderedQuotationMail {
  text: string;
  html: string;
  subject: string;
}

const DEFAULT_SUBJECT = 'הצעת מחיר מיזוג אוויר | {פרויקט}';
const DEFAULT_BODY =
  'שלום {לקוח},\n\nמצורפת הצעת מחיר מספר {מספר} עבור {פרויקט}.\nנשמח לעמוד לשירותך בכל שאלה.\n\nבברכה,\n{חתימה}';
const QUOTE_WORDS = /הצעת מחיר/g;
const ORDER_WORD = 'הזמנה';

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** `{name}` placeholders from settings (prototype `fill`): an unknown or empty one is left out. */
export const fillMailTemplate = (
  template: string,
  variables: Record<string, string>,
): string =>
  template.replace(
    /\{([^{}]+)\}/g,
    (_match, key: string) => variables[key] ?? '',
  );

const settingText = (settings: unknown, key: string): string => {
  const value =
    settings && typeof settings === 'object'
      ? (settings as Record<string, unknown>)[key]
      : undefined;

  return typeof value === 'string' && value.trim() !== '' ? value : '';
};

/** Subject and body of the mail that carries a quote (or an order, where "הצעת מחיר" becomes "הזמנה"). */
export const renderQuotationMail = (
  templates: unknown,
  variables: IQuotationMailVariables,
  isOrder: boolean,
): IRenderedQuotationMail => {
  const asRecord: Record<string, string> = { ...variables };
  const adapt = (text: string): string =>
    isOrder ? text.replace(QUOTE_WORDS, ORDER_WORD) : text;
  const subject = adapt(
    fillMailTemplate(
      settingText(templates, 'quoteEmailSubject') || DEFAULT_SUBJECT,
      asRecord,
    ),
  );
  const text = adapt(
    fillMailTemplate(
      settingText(templates, 'quoteEmail') || DEFAULT_BODY,
      asRecord,
    ),
  );
  const html = `<p dir="rtl">${text
    .split('\n')
    .map(escapeHtml)
    .join('<br>')}</p>`;

  return { subject, text, html };
};
