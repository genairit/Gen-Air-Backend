import { resolveTamaChanges } from './project-tama.utility';

describe('resolveTamaChanges', () => {
  const current = { isTama: false, tamaNotes: null };

  it('returns nothing when no TAMA field is sent', () => {
    expect(resolveTamaChanges({}, current)).toEqual({});
  });

  it('keeps a trimmed note while the switch is on', () => {
    expect(
      resolveTamaChanges(
        { isTama: true, tamaNotes: '  קומה 5 מוסף  ' },
        current,
      ),
    ).toEqual({ isTama: true, tamaNotes: 'קומה 5 מוסף' });
  });

  it('clears the note when the switch goes off', () => {
    expect(
      resolveTamaChanges({ isTama: false }, { isTama: true, tamaNotes: 'ישן' }),
    ).toEqual({ isTama: false, tamaNotes: null });
  });

  it('edits only the note of a TAMA project', () => {
    expect(
      resolveTamaChanges(
        { tamaNotes: 'חדש' },
        { isTama: true, tamaNotes: 'ישן' },
      ),
    ).toEqual({ isTama: true, tamaNotes: 'חדש' });
  });
});
