import { QUOTATION_SCAN } from './quotation-scan.constant';
import type { TScannedDraft } from './quotation-scan.interface';

const text = (value: unknown): string =>
  typeof value === 'string'
    ? value.trim().slice(0, QUOTATION_SCAN.MAX_FIELD_LENGTH)
    : '';

const amount = (value: unknown): number => {
  const parsed =
    typeof value === 'number'
      ? value
      : Number(
          (typeof value === 'string' ? value : '').replace(/[^\d.-]/g, ''),
        );
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
};

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** Turns the model's tool arguments into a clean draft; anything malformed becomes empty, never an exception. */
export const normalizeScannedQuotation = (raw: string): TScannedDraft => {
  let parsed: Record<string, unknown> = {};
  try {
    parsed = record(JSON.parse(raw));
  } catch {
    parsed = {};
  }
  const client = record(parsed.client);
  const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
  const items = rawItems
    .map((entry) => record(entry))
    .map((entry) => ({
      isSection: entry.section === true,
      code: text(entry.code),
      description: text(entry.desc),
      quantity: amount(entry.qty) || 1,
      unit: text(entry.unit) || "יח'",
      price: amount(entry.price),
    }))
    .filter((item) => item.description !== '' || item.code !== '')
    .slice(0, QUOTATION_SCAN.MAX_ITEMS);

  return {
    company: text(parsed.company),
    number: text(parsed.number),
    date: text(parsed.date),
    project: text(parsed.project),
    discount: text(parsed.discount),
    notes: text(parsed.notes),
    client: {
      name: text(client.name),
      phone: text(client.phone),
      email: text(client.email),
      address: text(client.address),
    },
    items,
  };
};
