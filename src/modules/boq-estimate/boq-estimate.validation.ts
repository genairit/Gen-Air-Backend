import Joi from 'joi';
import { BadRequestException } from '@nestjs/common';
import { BOQ_LIMITS } from './boq-estimate.constant';
import type { IBoqEstimateData, IBoqParams } from './boq-estimate.interface';

const code = Joi.string().max(BOQ_LIMITS.CODE_LENGTH).required();
const text = Joi.string().allow('').max(BOQ_LIMITS.TEXT_LENGTH);
const qty = Joi.number().min(0).max(1_000_000);
const lineList = Joi.array().max(BOQ_LIMITS.LINES_PER_TYPE);
const price = Joi.alternatives(Joi.number().min(0), Joi.string().allow(''));

const typeSchema = Joi.object({
  id: Joi.string().max(60).required(),
  name: Joi.string().allow('').max(BOQ_LIMITS.NAME_LENGTH).required(),
  floor: Joi.string().allow('').max(BOQ_LIMITS.FLOOR_LENGTH),
  building: Joi.string().allow('').max(BOQ_LIMITS.FLOOR_LENGTH),
  area: Joi.number().min(0).max(100000),
  count: Joi.number().integer().min(1).max(10_000),
  system: Joi.string().valid('mc', 'wa', 'vrf', 'prep').required(),
  equip: Joi.string().allow('').max(BOQ_LIMITS.CODE_LENGTH),
  planned: text,
  units: lineList.items(
    Joi.object({ code, qty, room: text, kind: Joi.string().allow('').max(30) }),
  ),
  conds: lineList.items(Joi.object({ code, qty })),
  pipe: text,
  duct: Joi.string().valid('mr', 'pm', ''),
  ductSegs: text,
  bends: qty,
  grS: text,
  grR: text,
  ga: qty,
  mamad: Joi.boolean(),
  heated: qty,
  vent: lineList.items(Joi.object({ code, qty: qty.required(), how: text })),
  extra: lineList.items(
    Joi.object({
      code,
      qty: qty.required(),
      src: Joi.string().valid('plan', 'auto', 'assume', 'manual'),
      how: text,
    }),
  ),
  removed: Joi.array().items(Joi.string().max(BOQ_LIMITS.CODE_LENGTH)).max(100),
});

const questionSchema = Joi.object({
  id: Joi.string().max(60).required(),
  title: Joi.string().max(BOQ_LIMITS.TEXT_LENGTH).required(),
  answer: text,
  permanent: Joi.boolean(),
  seen: text,
  assumed: text,
  options: Joi.array().max(3).items(Joi.string().max(120)),
  by: text,
  at: text,
});

const sketchSchema = Joi.object({
  approved: Joi.boolean().required(),
  approvedAt: Joi.string().max(40),
  by: text,
  ids: Joi.array().max(20).items(Joi.string().max(60)),
});

const frozenPriceSchema = Joi.object({
  code,
  description: Joi.string().allow('').max(BOQ_LIMITS.TEXT_LENGTH),
  unit: Joi.string().allow('').max(40),
  price: Joi.number().min(0),
  category: Joi.string().allow('').max(120),
  sortOrder: Joi.number(),
});

const dataSchema = Joi.object({
  step: Joi.number().integer().min(1).max(8),
  notes: Joi.string().allow('').max(2000),
  scale: Joi.string().valid('1:50', '1:100'),
  questions: Joi.array().max(100).items(questionSchema),
  sketch: sketchSchema,
  frozenPrices: Joi.array().max(2000).items(frozenPriceSchema),
  types: Joi.array().items(typeSchema).max(BOQ_LIMITS.TYPES).required(),
  params: Joi.object().pattern(Joi.string(), Joi.number()),
  projPrices: Joi.object()
    .pattern(Joi.string().max(BOQ_LIMITS.CODE_LENGTH), price)
    .max(BOQ_LIMITS.PROJECT_PRICES),
  openPrice: Joi.array()
    .items(Joi.string().max(BOQ_LIMITS.CODE_LENGTH))
    .max(500),
  smoke: Joi.object({
    margin: Joi.number().min(0.1).max(1),
    rows: Joi.array()
      .max(BOQ_LIMITS.SMOKE_ROWS)
      .items(
        Joi.object({
          code,
          qty,
          net: price,
          note: text,
        }),
      ),
  }),
});

const paramsSchema = Joi.object<IBoqParams>({
  ductSpare: Joi.number().min(0).required(),
  bendMeters: Joi.number().min(0).required(),
  divWarn: Joi.number().min(0).required(),
  divPick: Joi.number().min(0).required(),
  divHydro: Joi.number().min(0).required(),
  floorH: Joi.number().min(0).required(),
  heatKitMax: Joi.number().min(0).required(),
  heatKitBtu: Joi.number().min(0).required(),
  ventDisc: Joi.number().min(0).max(100).required(),
  minMcBtu: Joi.number().min(0).required(),
});

const check = <T>(schema: Joi.Schema, value: unknown, label: string): T => {
  const result: Joi.ValidationResult<T> = schema.validate(value, {
    abortEarly: true,
  });
  if (result.error) {
    throw new BadRequestException(`${label}: ${result.error.message}`);
  }

  return result.value;
};

export const validateEstimateData = (value: unknown): IBoqEstimateData =>
  check<IBoqEstimateData>(dataSchema, value, 'נתוני כתב הכמויות');

export const validateParams = (value: unknown): IBoqParams =>
  check<IBoqParams>(paramsSchema, value, 'פרמטרים');
