import {
  parseTamaApartments,
  defaultApartmentOwnership,
} from './tama-apartments.utility';

import { APARTMENT_OWNERSHIP } from '../constants/apartment-commercial.constant';

describe('parseTamaApartments', () => {
  it('reads numbers and ranges', () => {
    expect([...parseTamaApartments('19,20, 25-28')]).toEqual([
      '19',
      '20',
      '25',
      '26',
      '27',
      '28',
    ]);
  });

  it('treats "אין" and empty as no apartments', () => {
    expect(parseTamaApartments('אין').size).toBe(0);
    expect(parseTamaApartments(null).size).toBe(0);
  });

  it('ignores a backwards or absurd range', () => {
    expect(parseTamaApartments('9-3').size).toBe(0);
    expect(parseTamaApartments('1-99999').size).toBe(0);
  });
});

describe('defaultApartmentOwnership', () => {
  it('landowner when listed, buyer otherwise', () => {
    expect(defaultApartmentOwnership('19,20', '19')).toBe(
      APARTMENT_OWNERSHIP.LANDOWNER,
    );
    expect(defaultApartmentOwnership('19,20', '7')).toBe(
      APARTMENT_OWNERSHIP.BUYER,
    );
    expect(defaultApartmentOwnership('אין', '7')).toBe(
      APARTMENT_OWNERSHIP.BUYER,
    );
  });

  it('no default when the building has no list', () => {
    expect(defaultApartmentOwnership(null, '7')).toBeNull();
    expect(defaultApartmentOwnership('  ', '7')).toBeNull();
  });
});
