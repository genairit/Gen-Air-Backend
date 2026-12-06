export const PROJECT_BOQ_WHOLE_COUNT_ERROR =
  'יש להזין מספר שלם ליחידות ולערכות';

export const PROJECT_BOQ_BASIS = {
  FIXED: 'fixed',
  CONDITIONAL: 'conditional',
  MEASUREMENT: 'project_measurement',
  MANUAL: 'manual',
} as const;
export const PROJECT_BOQ_REVIEW = {
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
} as const;
export const PROJECT_BOQ_QUANTITY_PATTERN = /^\d{1,8}(?:\.\d{1,8})?$/;
export const PROJECT_BOQ_COST_PATTERN = /^\d{1,12}(?:\.\d{1,4})?$/;
export const PROJECT_BOQ_LIMITS = {
  MAX_LINES: 500,
  MAX_NOTES_LENGTH: 1000,
  MAX_SYSTEM_LENGTH: 200,
  MAX_COMPONENT_LENGTH: 300,
  MAX_JENNY_ROUNDS: 3,
  MAX_JENNY_CATALOGUE_ITEMS: 200,
} as const;
export const PROJECT_BOQ_SOURCE_KEY_PREFIX = {
  MANUAL: 'manual',
} as const;
export const PROJECT_BOQ_EXPORT = {
  DOCUMENT_TITLE: 'כתב רכש',
} as const;
export const PROJECT_BOQ_JENNY_TOOL = {
  NAME: 'addCatalogueItems',
  DESCRIPTION:
    'Add catalogue items to the purchase bill. The server expands each item into its materials using the catalogue material breakdown, so never send material quantities.',
  PARAMETERS: {
    type: 'object',
    additionalProperties: false,
    required: ['items'],
    properties: {
      items: {
        type: 'array',
        maxItems: PROJECT_BOQ_LIMITS.MAX_JENNY_CATALOGUE_ITEMS,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['catalogueItemId', 'quantity', 'systemTitle'],
          properties: {
            catalogueItemId: { type: 'string' },
            quantity: {
              type: 'string',
              description: 'Positive decimal string',
            },
            systemTitle: {
              type: 'string',
              description: 'System or area, Hebrew',
            },
          },
        },
      },
    },
  },
} as const;
export const PROJECT_BOQ_JENNY_PROMPT = [
  'You are Jenny, a purchasing assistant for an HVAC contractor in Israel.',
  'You prepare a purchase bill (כתב רכש) for one project.',
  'You receive the project catalogue items grouped by source document: quotations and bills of quantities.',
  'Choose the items the project will actually install and call addCatalogueItems with them.',
  'Prefer approved quotations; when a quotation and a bill of quantities describe the same work, use only one of them so nothing is counted twice.',
  'Keep each item quantity exactly as the source document states it, and keep its system or area as systemTitle.',
  'Only use catalogueItemId values from the input. The server calculates the materials, never compute them yourself.',
  'After adding the items, answer בעברית in one or two short sentences that say which sources you used.',
].join(' ');
export const PROJECT_BOQ_JENNY_MESSAGES = {
  NO_CATALOGUE: 'לא מצאתי פריטי קטלוג בהצעות המחיר או בכתבי הכמויות של התיק.',
  NO_LINES: 'לא מצאתי חומרים לפריטי הקטלוג שבחרתי. אפשר להוסיף שורות ידנית.',
  NOT_CONFIGURED: 'ג׳ני אינה זמינה כרגע',
  FAILED: 'ג׳ני לא הצליחה למלא את הטבלה. אפשר לנסות שוב.',
} as const;
