export interface IArchitectPlanFile {
  id: string;
  name: string;
  content: Buffer;
  mimeType: string;
}

export interface IArchitectPlanLine {
  sku: string;
  quantity: number;
  evidence: string;
}

export interface IArchitectPlanArea {
  name: string;
  repeatCount: number;
  lines: IArchitectPlanLine[];
}

export interface IArchitectPlanAnalysis {
  questions: string[];
  areas: IArchitectPlanArea[];
}
