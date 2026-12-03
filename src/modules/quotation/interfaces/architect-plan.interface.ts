import type { IBuildingTakeoff } from '../building-prototype/building-takeoff.interface';
import type { ICommercialTakeoff } from '../commercial-pricing/commercial-takeoff.interface';

export interface IArchitectPlanFile {
  id: string;
  name: string;
  content: Buffer;
  mimeType: string;
}

export interface IArchitectPlanLine {
  sku: string;
  page: number;
  quantity: number;
  evidence: string;
  sourceId: string;
}

export interface IArchitectPlanArea {
  name: string;
  repeatCount: number;
  lines: IArchitectPlanLine[];
}

export interface IArchitectPlanAnalysis {
  questions: string[];
  areas: IArchitectPlanArea[];
  building?: IBuildingTakeoff;
  commercial?: ICommercialTakeoff;
}
