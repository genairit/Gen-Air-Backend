import type {
  IBoqType,
  IBoqLine,
  ISmokeRow,
  TBoqScope,
  IBoqParams,
  ISmokeLine,
  IBoqMissing,
  IBoqSmokeItem,
  IBoqTypeResult,
  IBoqEstimateData,
  IBoqPricingContext,
  IBoqEstimateResult,
} from './boq-estimate.interface';

const CENT = 100;
const EPSILON = 1e-9;
const HUNDRED = 100;
const DEFAULT_MARGIN = 0.7;
const SMOKE_WASTE = 1.15;
const FAN_INSTALL = 750 + 450;
const FAN_ONLY_INSTALL = 750;
const LG_FACTOR = 0.125;
const HISENSE_FACTOR = 0.4;
const ACP_COST_FACTOR = 0.27;
const ACP_SALE_FACTOR = 1.35;
const ACP_UNIT_INSTALL = 500;
const UNIT = "יח'";
const EQUIPMENT = 'ציוד';
const INSTALL_PIPE = 'IN-PI';
const VENT_PATTERN = /^FN-|^FD-|^DU-EX/;
const BTU_PATTERN = /(\d{4,6})\s*BTU/i;
const FAN_CODE = /^FN-/;

export const round2 = (value: unknown): number =>
  Math.round((Number(value) || 0) * CENT) / CENT;

/** Sums a typed expression such as "1.9+8.3+2.8"; separators are +, comma and whitespace. */
export const sumExpression = (
  value: string | number | null | undefined,
): number =>
  String(value ?? '')
    .split(/[+,\s]+/)
    .map((part) => Number.parseFloat(part))
    .filter((part) => !Number.isNaN(part))
    .reduce((sum, part) => sum + part, 0);

const priceOf = (
  data: IBoqEstimateData,
  context: IBoqPricingContext,
  code: string,
): Pick<IBoqLine, 'price' | 'description' | 'unit' | 'category'> & {
  priceSource: IBoqLine['priceSource'];
} => {
  const override = data.projPrices?.[code];
  const listed = context.prices.get(code);
  if (override !== undefined && override !== null && override !== '') {
    return {
      price: Number(override) || 0,
      description: listed?.description ?? '',
      unit: listed?.unit ?? UNIT,
      category: listed?.category ?? '',
      priceSource: 'project',
    };
  }
  if (listed) {
    return {
      price: Number(listed.price) || 0,
      description: listed.description,
      unit: listed.unit,
      category: listed.category,
      priceSource: 'list',
    };
  }
  const fromCatalogue = context.catalogue.get(code);
  if (fromCatalogue) {
    return {
      price: Number(fromCatalogue.price) || 0,
      description: fromCatalogue.description,
      unit: fromCatalogue.unit,
      category: EQUIPMENT,
      priceSource: 'catalogue',
    };
  }
  return {
    price: 0,
    description: '',
    unit: UNIT,
    category: '',
    priceSource: 'missing',
  };
};

const btuOf = (context: IBoqPricingContext, code: string): number => {
  const listed = context.prices.get(code);
  if (listed) {
    const match = listed.description.replace(/,/g, '').match(BTU_PATTERN);
    return match ? Number(match[1]) : 0;
  }
  return context.catalogue.get(code)?.btu ?? 0;
};

/** One apartment / area type to its priced lines. */
export const boqLines = (
  data: IBoqEstimateData,
  scope: TBoqScope,
  type: IBoqType,
  context: IBoqPricingContext,
): { lines: IBoqLine[]; diversity: number | null } => {
  const params: IBoqParams = { ...context.params, ...data.params };
  const out: IBoqLine[] = [];
  let diversity: number | null = null;

  const add = (
    code: string | undefined,
    quantity: unknown,
    source: IBoqLine['source'],
    how = '',
  ): void => {
    const qty = Number(quantity);
    if (!code || !qty) {
      return;
    }
    const price = priceOf(data, context, code);
    out.push({
      code,
      description: price.description || code,
      unit: price.unit,
      qty: round2(qty),
      price: price.price,
      category: price.category,
      source,
      how,
      total: 0,
      priceSource: price.priceSource,
    });
  };

  if (type.system === 'mc') {
    add(type.equip, 1, 'plan', type.planned ? `מתוכנן: ${type.planned}` : '');
    add('IN-MC', 1, 'auto');
    add('IN-TH', 1, 'auto', 'כלל: טרמוסטט למיני מרכזי');
  }

  if (type.system === 'wa') {
    (type.units ?? []).forEach((unit) => {
      add(unit.code, unit.qty || 1, 'plan', unit.room ?? '');
      add('IN-WA', unit.qty || 1, 'auto', 'התקנה לכל מזגן');
    });
  }

  if (type.system === 'vrf') {
    let evaporatorBtu = 0;
    (type.units ?? []).forEach((unit) => {
      const qty = Number(unit.qty) || 1;
      evaporatorBtu += btuOf(context, unit.code) * qty;
      add(unit.code, qty, 'plan', unit.room ?? '');
      if (unit.kind === 'עילי') {
        add('RC-01', qty, 'auto', 'מאייד עילי ← שלט');
        add('IN-VW', qty, 'auto');
      } else {
        add('TH-01', qty, 'auto', 'נסתר / קסטה ← טרמוסטט');
        add('IN-TH', qty, 'auto');
        add(
          unit.kind === 'קסטה' || unit.kind === 'לחץ נמוך' ? 'IN-VL' : 'IN-VM',
          qty,
          'auto',
        );
      }
    });
    (type.conds ?? []).forEach((cond) => {
      add(cond.code, cond.qty || 1, 'plan');
      add('IN-VC', cond.qty || 1, 'auto');
      add('BR-01', cond.qty || 1, 'auto', 'חנוכייה לכל מעבה');
    });
    const condenserBtu = (type.conds ?? []).reduce(
      (sum, cond) => sum + btuOf(context, cond.code) * (Number(cond.qty) || 1),
      0,
    );
    diversity = condenserBtu ? evaporatorBtu / condenserBtu : 0;
  }

  const pipeMetres = sumExpression(type.pipe);
  if (pipeMetres) {
    add(
      INSTALL_PIPE,
      Math.ceil(pipeMetres - EPSILON),
      'plan',
      `${String(type.pipe).replace(/\+/g, ' + ')} = ${round2(pipeMetres)}`,
    );
  }

  if (type.system !== 'prep') {
    if (type.duct === 'mr') {
      add('DU-MR', 1, 'plan', 'מרכזיה – תעלת פח קצרה בין היחידה לשרשורים');
    }
    if (type.duct === 'pm') {
      const segments = sumExpression(type.ductSegs);
      const bends = Number(type.bends) || 0;
      const raw =
        (segments + bends * params.bendMeters) *
        (1 + params.ductSpare / HUNDRED);
      add(
        'DU-PM',
        Math.ceil(raw - EPSILON),
        'plan',
        `תעלת פח ${round2(segments)} מ' + ${bends} כיפופים = ${round2(
          segments + bends * params.bendMeters,
        )} × ${1 + params.ductSpare / HUNDRED} = ${round2(raw)}`,
      );
    }
    const supply = sumExpression(type.grS);
    const air = sumExpression(type.grR);
    if (supply) {
      add(
        'IN-GR',
        supply,
        'plan',
        `אספקה: ${String(type.grS).replace(/\+/g, ' + ')}`,
      );
    }
    if (air) {
      add(
        'IN-GR',
        air,
        'plan',
        `א"ח קווי: ${String(type.grR).replace(/\+/g, ' + ')}`,
      );
    }
    if (Number(type.ga)) {
      add('IN-GA', Number(type.ga), 'plan', 'גריל א"ח');
    }
    if (type.mamad) {
      add('IN-GM', 2, 'auto', 'ממ"ד עם יציאת אספקה = תמיד 2 (אספקה + א"ח)');
    }
  }

  if (scope === 'heat' && Number(type.heated)) {
    add(
      'HT-KIT',
      1,
      'auto',
      Number(type.heated) > params.heatKitMax
        ? `מעל ${params.heatKitMax} מ"ר – לבדוק`
        : 'קיט לדירה',
    );
    add('HT-FL', Number(type.heated), 'plan', 'שטח מחומם');
  }

  if (scope === 'acvent') {
    (type.vent ?? []).forEach((item) => {
      add(item.code, item.qty, 'plan', item.how ?? '');
      const line = out[out.length - 1];
      if (line && FAN_CODE.test(line.code)) {
        line.price = round2(line.price * (1 - params.ventDisc / HUNDRED));
        line.how = `${line.how ? `${line.how} · ` : ''}הנחת ${params.ventDisc}%`;
      }
    });
  }

  (type.extra ?? []).forEach((extra) =>
    add(extra.code, extra.qty, extra.src ?? 'manual', extra.how ?? ''),
  );

  let lines =
    scope === 'install'
      ? out.filter((line) => line.category !== EQUIPMENT)
      : out;
  if (scope === 'prep' || type.system === 'prep') {
    lines = lines.filter(
      (line) => line.code === INSTALL_PIPE || line.source === 'manual',
    );
  }
  (type.removed ?? []).forEach((code) => {
    lines = lines.filter((line) => line.code !== code);
  });
  return {
    lines: lines.map((line) => ({
      ...line,
      total: round2(line.qty * line.price),
    })),
    diversity,
  };
};

const linesTotal = (lines: Array<{ qty: number; price: number }>): number =>
  lines.reduce(
    (sum, line) => sum + (Number(line.qty) || 0) * (Number(line.price) || 0),
    0,
  );

/** Sale price of one smoke / equipment row: net cost to sale price by the item's pricing kind. */
export const smokeSale = (
  margin: number,
  item: IBoqSmokeItem | undefined,
  row: ISmokeRow,
): number => {
  const typed =
    row.net !== undefined && row.net !== '' ? Number(row.net) : undefined;
  const net = typed ?? (item ? Number(item.net) : 0);
  if (!net || !item) {
    return 0;
  }
  const m = margin || DEFAULT_MARGIN;
  switch (item.kind) {
    case 'fixed':
      return round2(net);
    case 'lg':
      return round2((net * LG_FACTOR) / m);
    case 'hisense':
      return round2((net * HISENSE_FACTOR) / m);
    case 'acp':
      return round2(
        net * ACP_COST_FACTOR * ACP_SALE_FACTOR +
          (item.unit === UNIT ? ACP_UNIT_INSTALL : 0),
      );
    case 'pipe':
      return round2((net * SMOKE_WASTE) / m);
    default: {
      const install =
        item.kind === 'fan'
          ? FAN_INSTALL
          : item.kind === 'fanr'
            ? FAN_ONLY_INSTALL
            : 0;
      return round2(((item.waste ? net * SMOKE_WASTE : net) + install) / m);
    }
  }
};

const smokeLines = (
  data: IBoqEstimateData,
  context: IBoqPricingContext,
): ISmokeLine[] => {
  const margin = Number(data.smoke?.margin) || DEFAULT_MARGIN;
  return (data.smoke?.rows ?? [])
    .filter((row) => Number(row.qty))
    .map((row) => {
      const item = context.smokeItems.get(row.code);
      const price = smokeSale(margin, item, row);
      const qty = Number(row.qty);
      return {
        code: row.code,
        description: item?.description ?? row.code,
        unit: item?.unit ?? UNIT,
        qty,
        price,
        total: round2(qty * price),
        note: row.note ?? '',
        group: item?.group ?? 'שחרור עשן ואוורור ציבורי',
      };
    });
};

/** Prices a whole estimate: every type, the smoke section, totals and the lines still without a price. */
export const computeEstimate = (
  data: IBoqEstimateData,
  scope: TBoqScope,
  context: IBoqPricingContext,
): IBoqEstimateResult => {
  const missing: IBoqMissing[] = [];
  const open = data.openPrice ?? [];
  const types: IBoqTypeResult[] = (data.types ?? []).map((type) => {
    const { lines, diversity } = boqLines(data, scope, type, context);
    lines
      .filter((line) => !line.price && !open.includes(line.code))
      .forEach((line) =>
        missing.push({
          typeName: type.name,
          code: line.code,
          description: line.description,
        }),
      );
    return {
      id: type.id,
      name: type.name,
      count: Number(type.count) || 1,
      lines,
      total: round2(linesTotal(lines)),
      ac: round2(
        linesTotal(lines.filter((line) => !VENT_PATTERN.test(line.code))),
      ),
      vent: round2(
        linesTotal(lines.filter((line) => VENT_PATTERN.test(line.code))),
      ),
      diversity,
    };
  });
  const smoke = smokeLines(data, context);
  smoke
    .filter((line) => !line.price)
    .forEach((line) =>
      missing.push({
        typeName: 'שחרור עשן',
        code: line.code,
        description: line.description,
      }),
    );
  const typesTotal = round2(
    types.reduce((sum, type) => sum + type.total * type.count, 0),
  );
  const smokeTotal = round2(linesTotal(smoke));
  return {
    types,
    smoke,
    typesTotal,
    smokeTotal,
    total: round2(typesTotal + smokeTotal),
    missing,
  };
};
