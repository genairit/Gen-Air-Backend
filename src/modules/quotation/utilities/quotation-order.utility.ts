import Decimal from 'decimal.js';
import type { SaleTypeType } from '../constants/sale-type.constant';
import { SALE_TYPE_PAYMENT } from '../constants/sale-type-payment.constant';

export interface IOrderPaymentStage {
  pct: number;
  text: string;
  amount: string;
}

const FULL_PAYMENT_TEXT = 'מלוא התמורה עם אישור ההזמנה';
const STAGE_PATTERN = /(\d+(?:\.\d+)?)\s*%\s*(.*)/;

/** Payment stages of an order (prototype payStages): "30% …" lines of the sale type's paragraph; none = one full payment. */
export const orderPaymentStages = (
  saleType: SaleTypeType | null,
  total: string,
): IOrderPaymentStage[] => {
  const paragraph = saleType ? SALE_TYPE_PAYMENT[saleType].pay : '';
  const found = paragraph
    .split('\n')
    .map((line) => STAGE_PATTERN.exec(line))
    .filter((match): match is RegExpExecArray => match !== null)
    .map((match) => ({
      pct: Number(match[1]),
      text: match[2].replace(/[.;]\s*$/, '').trim(),
    }));
  const stages =
    found.length > 0 ? found : [{ pct: 100, text: FULL_PAYMENT_TEXT }];

  return stages.map((stage) => ({
    ...stage,
    amount: new Decimal(total)
      .times(stage.pct)
      .div(100)
      .toDecimalPlaces(2)
      .toString(),
  }));
};
