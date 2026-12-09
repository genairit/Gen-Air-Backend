import {
  APARTMENT_OWNERSHIP,
  ApartmentOwnershipType,
} from '../constants/apartment-commercial.constant';

const NONE_PATTERN = /^(אין|לא|-|0)$/;
const RANGE_PATTERN = /^(\d+)\s*-\s*(\d+)$/;
const MAX_RANGE = 500;

/** "19,20,25-28" -> {"19","20","25","26","27","28"}; "אין" or empty -> no apartments. */
export const parseTamaApartments = (list: string | null): Set<string> => {
  const text = (list ?? '').trim();
  const numbers = new Set<string>();
  if (!text || NONE_PATTERN.test(text)) {
    return numbers;
  }
  for (const part of text.split(/[,\s;]+/).filter(Boolean)) {
    const range = RANGE_PATTERN.exec(part);
    if (!range) {
      numbers.add(part);
      continue;
    }
    const from = Number(range[1]);
    const to = Number(range[2]);
    if (to >= from && to - from < MAX_RANGE) {
      for (let n = from; n <= to; n++) {
        numbers.add(String(n));
      }
    }
  }
  return numbers;
};

/**
 * Prototype `occOf`: a TAMA apartment's owner is the landowner, any other apartment's the buyer.
 * A building with no list recorded gives no default (we cannot tell).
 */
export const defaultApartmentOwnership = (
  list: string | null | undefined,
  apartmentNumber: string,
): ApartmentOwnershipType | null => {
  if (list == null || list.trim() === '') {
    return null;
  }
  return parseTamaApartments(list).has(apartmentNumber.trim())
    ? APARTMENT_OWNERSHIP.LANDOWNER
    : APARTMENT_OWNERSHIP.BUYER;
};
