import { termsFromSettings } from './quotation-terms.utility';

const defaults = {
  general: ['g1'],
  payment: ['p1'],
  delivery: ['d1'],
  warranty: ['w1'],
  additional: ['a1'],
  approval: 'ok',
};

describe('termsFromSettings', () => {
  it('keeps the built-in terms when nothing is saved', () => {
    expect(termsFromSettings('  ', defaults)).toBe(defaults);
    expect(termsFromSettings(null, defaults)).toBe(defaults);
  });

  it('replaces a section by its title', () => {
    const terms = termsFromSettings(
      'אחריות\nשנתיים\nעל הכל\n\nמסירה\nבתוך חודש',
      defaults,
    );
    expect(terms.warranty).toEqual(['שנתיים', 'על הכל']);
    expect(terms.delivery).toEqual(['בתוך חודש']);
    expect(terms.general).toEqual(['g1']);
    expect(terms.approval).toBe('ok');
  });

  it('adds an unknown block under additional terms', () => {
    const terms = termsFromSettings('ביטול\nבתשלום 40%', defaults);
    expect(terms.additional).toEqual(['a1', 'ביטול', 'בתשלום 40%']);
  });
});
