export interface IProjectEstimateAreas {
  name: string;
  areas: {
    name: string;
    repeatCount: number;
    lines: { quantity: string; catalogueItemId: string }[];
  }[];
}

export interface IProjectCatalogueUsage {
  sku: string;
  quantity: string;
  systemTitle: string;
  description: string;
  catalogueItemId: string;
}

export interface IProjectCatalogueSource {
  label: string;
  items: IProjectCatalogueUsage[];
}

export interface IJennyCatalogueSelection {
  quantity: string;
  systemTitle: string;
  catalogueItemId: string;
}

export interface IProjectBoqDraftLine {
  notes: string;
  materialId: string;
  systemTitle: string;
  materialCode: string;
  materialName: string;
  materialUnit: string;
  componentTitle: string;
  requiredQuantity: string | null;
  estimatedUnitCost: string | null;
}

export interface IProjectBoqJennyDraft {
  message: string;
  lines: IProjectBoqDraftLine[];
  unmappedCatalogueItems: string[];
}

export interface IProjectBoqExport {
  fileUrl: string;
  fileName: string;
}
