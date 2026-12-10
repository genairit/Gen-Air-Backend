export type TBoqScope =
  'ac' | 'acvent' | 'install' | 'smoke' | 'smokeonly' | 'heat' | 'prep';

export type TBoqSystem = 'mc' | 'wa' | 'vrf' | 'prep';

export type TBoqLineSource = 'plan' | 'auto' | 'assume' | 'manual';

export type TSmokeKind =
  | 'raam'
  | 'fan'
  | 'fanr'
  | 'offer'
  | 'pipe'
  | 'lg'
  | 'hisense'
  | 'acp'
  | 'fixed';

export interface IBoqParams {
  floorH: number;
  divWarn: number;
  divPick: number;
  divHydro: number;
  ventDisc: number;
  minMcBtu: number;
  ductSpare: number;
  bendMeters: number;
  heatKitMax: number;
  heatKitBtu: number;
}

export interface IBoqModelMapEntry {
  code: string;
  model: string;
}

export interface IBoqPriceItem {
  code: string;
  unit: string;
  price: number;
  category: string;
  sortOrder: number;
  description: string;
}

export interface IBoqSmokeItem {
  net: number;
  code: string;
  unit: string;
  group: string;
  waste: boolean;
  kind: TSmokeKind;
  sortOrder: number;
  description: string;
}

/** A catalogue product that a plan can name by SKU when the BOQ price list has no such code. */
export interface IBoqCatalogueFallback {
  btu: number;
  unit: string;
  price: number;
  description: string;
}

export interface IBoqUnit {
  code: string;
  qty?: number;
  room?: string;
  kind?: string;
}

export interface IBoqCode {
  code: string;
  qty?: number;
}

export interface IBoqExtra {
  qty: number;
  code: string;
  how?: string;
  src?: TBoqLineSource;
}

/** One apartment or area type of an estimate, as typed by engineering. */
export interface IBoqType {
  id: string;
  ga?: number;
  name: string;
  grS?: string;
  grR?: string;
  pipe?: string;
  /** Optional floor the type serves; quote lines read "קומה N · name · …". */
  floor?: string;
  building?: string;
  /** Apartment area in square metres, as read from the plan. */
  area?: number;
  count?: number;
  equip?: string;
  bends?: number;
  mamad?: boolean;
  heated?: number;
  planned?: string;
  ductSegs?: string;
  system: TBoqSystem;
  units?: IBoqUnit[];
  conds?: IBoqCode[];
  removed?: string[];
  extra?: IBoqExtra[];
  duct?: 'mr' | 'pm' | '';
  vent?: Array<{ code: string; qty: number; how?: string }>;
}

export interface ISmokeRow {
  qty: number;
  code: string;
  note?: string;
  net?: number | string;
}

export type TBoqProjectPrices = Record<string, number | string>;

/** An open question to the architect / client; a permanent one becomes a standing rule for later BOQs. */
export interface IBoqQuestion {
  id: string;
  /** Who answered and when; stamped by the server. */
  by?: string;
  at?: string;
  title: string;
  /** What the reader saw in the plan, and what was assumed until it is answered. */
  seen?: string;
  answer?: string;
  assumed?: string;
  /** Up to three answer buttons. */
  options?: string[];
  permanent?: boolean;
}

export interface IBoqSketch {
  by?: string;
  /** The two apartments (types) chosen for the sketch. */
  ids?: string[];
  approved: boolean;
  approvedAt?: string;
}

export interface IBoqEstimateData {
  /** Workflow step 1-8 (prototype BOQ_STEPS). */
  step?: number;
  notes?: string;
  scale?: string;
  types: IBoqType[];
  sketch?: IBoqSketch;
  openPrice?: string[];
  questions?: IBoqQuestion[];
  params?: Partial<IBoqParams>;
  projPrices?: TBoqProjectPrices;
  /** The price list as it was when the quote was produced; set by the server and then used for pricing. */
  frozenPrices?: IBoqPriceItem[];
  smoke?: { margin?: number; rows?: ISmokeRow[] };
}

export interface IBoqLine {
  qty: number;
  how: string;
  code: string;
  unit: string;
  price: number;
  total: number;
  category: string;
  description: string;
  source: TBoqLineSource;
  priceSource: 'project' | 'list' | 'catalogue' | 'missing';
}

export interface IBoqTypeResult {
  id: string;
  ac: number;
  name: string;
  vent: number;
  count: number;
  total: number;
  lines: IBoqLine[];
  diversity: number | null;
}

export interface ISmokeLine {
  qty: number;
  code: string;
  unit: string;
  note: string;
  price: number;
  total: number;
  group: string;
  description: string;
}

export interface IBoqMissing {
  code: string;
  typeName: string;
  description: string;
}

export interface IBoqEstimateResult {
  total: number;
  typesTotal: number;
  smokeTotal: number;
  smoke: ISmokeLine[];
  missing: IBoqMissing[];
  types: IBoqTypeResult[];
}

export type TBoqPriceMap = Map<string, IBoqPriceItem>;
export type TBoqSmokeMap = Map<string, IBoqSmokeItem>;
export type TBoqCatalogueMap = Map<string, IBoqCatalogueFallback>;

export interface IBoqPricingContext {
  params: IBoqParams;
  prices: TBoqPriceMap;
  smokeItems: TBoqSmokeMap;
  catalogue: TBoqCatalogueMap;
}

export interface IBoqEstimate {
  id: string;
  name: string;
  scope: TBoqScope;
  projectId: string;
  updatedAt: string;
  data: IBoqEstimateData;
  quotationId: string | null;
  result: IBoqEstimateResult;
}

/** One row of the all-projects BOQ list. */
export interface IBoqEstimateListItem {
  id: string;
  name: string;
  step: number;
  total: number;
  scope: TBoqScope;
  projectId: string;
  updatedAt: string;
  openQuestions: number;
  missingPrices: number;
  ownerName: string | null;
  projectName: string | null;
}
