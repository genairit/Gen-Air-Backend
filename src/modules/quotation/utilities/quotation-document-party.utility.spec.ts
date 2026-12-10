import {
  quotationUnitLine,
  quotationCancelReason,
  quotationContactLines,
} from './quotation-document-party.utility';

describe('quotation document party lines', () => {
  it('prints the contact only when it is not the recipient itself', () => {
    expect(
      quotationContactLines({ name: 'דנה', phone: '050' }, 'אלון בנייה'),
    ).toEqual({ contactName: 'דנה', contactPhone: '050' });
    expect(quotationContactLines({ name: 'דנה' }, 'דנה')).toEqual({});
    expect(quotationContactLines(undefined, 'x')).toEqual({});
  });

  it('builds the building / floor / apartment line', () => {
    expect(
      quotationUnitLine({
        customerApartment: '5',
        customerFloor: 2,
        parentProject: { name: 'א' },
      } as never),
    ).toBe('בניין א · קומה 2 · דירה 5');
    expect(
      quotationUnitLine({
        customerApartment: '5',
        customerFloor: null,
        parentProject: { name: 'מבנה ב' },
      } as never),
    ).toBe('מבנה ב · דירה 5');
    expect(
      quotationUnitLine({
        customerApartment: null,
        customerFloor: null,
      } as never),
    ).toBeNull();
    expect(quotationUnitLine(null)).toBeNull();
  });

  it('uses the reason of the cancellation that is still in force', () => {
    const entry = (reason: string, restoredAt: string | null) => ({
      reason,
      restoredAt,
    });
    expect(
      quotationCancelReason({
        cancellationHistory: [entry('ישן', '2026-01-01'), entry('יקר', null)],
      } as never),
    ).toBe('יקר');
    expect(
      quotationCancelReason({ cancellationHistory: [] } as never),
    ).toBeNull();
  });
});
