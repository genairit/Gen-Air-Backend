import { QUOTATION_DECIMAL as Decimal } from '../constants/quotation.constant';

/** An optional extra: quantity 0 with a positive price (the prototype's `isOptLine`). */
export const isOptionLine = (
  quantity: string | number,
  price: string | number,
): boolean => new Decimal(quantity).isZero() && new Decimal(price).gt(0);
