export const DUPLICATE_REASONS = {
  TAX_ID: 'tax_id',
  PHONE: 'phone',
  EMAIL: 'email',
  NAME: 'name',
} as const;
export type DuplicateReasonType =
  (typeof DUPLICATE_REASONS)[keyof typeof DUPLICATE_REASONS];

/** Phone numbers and tax IDs compare by digits only; "050-123" equals "050123". */
export const digitsOf = (value: string | undefined): string =>
  (value ?? '').replace(/\D/g, '');

/** Names compare case-insensitively with collapsed spaces and no punctuation quotes. */
export const normalizedName = (value: string | undefined): string =>
  (value ?? '')
    .toLowerCase()
    .replace(/["'״׳]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const MIN_PHONE_DIGITS = 7;
const MIN_TAX_ID_DIGITS = 4;

/** Which fields are specific enough to search by. */
export const duplicateProbe = (input: {
  name?: string;
  phone?: string;
  email?: string;
  taxId?: string;
}) => ({
  name: normalizedName(input.name),
  email: (input.email ?? '').toLowerCase().trim(),
  phone:
    digitsOf(input.phone).length >= MIN_PHONE_DIGITS
      ? digitsOf(input.phone)
      : '',
  taxId:
    digitsOf(input.taxId).length >= MIN_TAX_ID_DIGITS
      ? digitsOf(input.taxId)
      : '',
});
