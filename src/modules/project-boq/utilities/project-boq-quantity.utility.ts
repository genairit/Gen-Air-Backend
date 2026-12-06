import Decimal from 'decimal.js';
import { MATERIAL_UNIT } from '@Modules/material/constants/material.constant';

export const isFractionalMaterialCount = (
  unit: string,
  quantity: string | null,
): boolean => {
  const isCounted = unit === MATERIAL_UNIT.UNIT || unit === MATERIAL_UNIT.SET;
  return isCounted && quantity !== null && !new Decimal(quantity).isInteger();
};
