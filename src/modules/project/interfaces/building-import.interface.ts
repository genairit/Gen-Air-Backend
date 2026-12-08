import { BuildingImportStatusType } from '../constants/building-import.constant';

export interface IBuildingImportRowResult {
  name: string;
  rowNumber: number;
  customerName: string;
  reason: string | null;
  customerIsNew: boolean;
  address: string | null;
  projectId: string | null;
  status: BuildingImportStatusType;
}

export interface IBuildingImportResult {
  total: number;
  ready: number;
  failed: number;
  dryRun: boolean;
  created: number;
  rows: IBuildingImportRowResult[];
}
