import {
  CREDIT_SKU,
  EQUIPMENT_ROLE,
  QUOTATION_DECIMAL as Decimal,
} from '../constants/quotation.constant';

/** Fixed price of a pipe line when the quote has a developer percent (prototype PIPE_FIXED). */
export const DEVELOPER_PIPE_PRICE = '150';

export interface IPricedLine {
  sku?: string;
  quantity: string;
  quotedPrice: string;
  description?: string;
  equipmentRole?: string | null;
}

const PIPE_SKU = 'IN-PI';

/** A pipe line (prototype isPipe): the pipe role, the IN-PI item, or a description that says צנרת. */
export const isPipeLine = (line: IPricedLine): boolean =>
  line.equipmentRole === EQUIPMENT_ROLE.PIPE ||
  line.sku === PIPE_SKU ||
  /צנרת/.test(line.description ?? '');

/** A negative quantity takes an item off the standard: 50% of its price, no developer share (prototype isStdCredit). */
export const isStandardCredit = (line: IPricedLine): boolean =>
  line.sku !== CREDIT_SKU && new Decimal(line.quantity).isNegative();

/**
 * The unit price the customer sees (prototype linePrice): the developer credit and negative prices stay as entered,
 * a negative quantity is half price, a pipe is fixed when there is a developer, everything else is grossed up
 * `price ÷ (1 − X%)` because the developer takes X% of the FINAL price.
 */
export const quotationLineUnitPrice = (
  line: IPricedLine,
  developerPercent = '0',
): string => {
  const price = new Decimal(line.quotedPrice);
  if (line.sku === CREDIT_SKU || price.isNegative()) {
    return price.toFixed();
  }
  if (isStandardCredit(line)) {
    return price.div(2).toDecimalPlaces(2).toFixed();
  }
  const percent = new Decimal(developerPercent);
  if (percent.lte(0) || percent.gte(100)) {
    return price.toFixed();
  }
  if (isPipeLine(line)) {
    return DEVELOPER_PIPE_PRICE;
  }

  return price
    .div(new Decimal(1).minus(percent.div(100)))
    .toDecimalPlaces(2)
    .toFixed();
};
