const CUSTOMER_FIELD_LABELS: Record<string, string> = {
  name: 'שם',
  taxId: 'ח.פ / ת.ז',
  address: 'כתובת',
  clientKind: 'סוג לקוח',
  saleType: 'תנאי מכירה ברירת מחדל',
  paymentTerms: 'תנאי תשלום',
  paymentSchedule: 'לוח תשלומים',
  phone: 'טלפון',
  email: 'אימייל',
  customerType: 'סוג',
};

export const ACTIVITY_EVENT_TEXT = {
  CUSTOMER_CREATED: 'הלקוח נוצר',
  TASK_CREATED: 'המשימה נוצרה',
  QUOTATION_CREATED: 'ההצעה נוצרה',
} as const;

/** "פרטי הלקוח עודכנו: שם, טלפון" from the keys of an update; unknown keys are not named. */
export const customerUpdatedText = (changes: object): string => {
  const labels = Object.keys(changes).flatMap((key) =>
    CUSTOMER_FIELD_LABELS[key] ? [CUSTOMER_FIELD_LABELS[key]] : [],
  );

  return labels.length > 0
    ? `פרטי הלקוח עודכנו: ${labels.join(', ')}`
    : 'פרטי הלקוח עודכנו';
};
