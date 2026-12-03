export type TBuildingScope =
  'ac' | 'acvent' | 'install' | 'smoke' | 'smokeonly' | 'heat' | 'prep';
export type TBuildingSystem = 'mc' | 'wa' | 'vrf' | 'prep';
export type TBuildingEquipmentKind =
  'wall' | 'concealed' | 'cassette' | 'low-pressure';

export interface IBuildingCitation {
  page: number;
  sourceId: string;
  evidence: string;
}

export interface IBuildingEquipment {
  code: string;
  quantity: number;
}

export interface IBuildingApartment extends IBuildingCitation {
  name: string;
  floor: string;
  count: number;
  bends: number;
  building: string;
  piping: number[];
  equipment: string;
  heatedArea: number;
  filterGrilles: number;
  ductSegments: number[];
  shelterSupply: boolean;
  system: TBuildingSystem;
  supplyGrilles: number[];
  returnGrilles: number[];
  duct: 'none' | 'mr' | 'pm';
  extras: IBuildingEquipment[];
  condensers: IBuildingEquipment[];
  ventilation: IBuildingEquipment[];
  units: (IBuildingEquipment & { kind: TBuildingEquipmentKind })[];
}

export interface IBuildingPublicLine
  extends IBuildingCitation, IBuildingEquipment {
  net: number | null;
}

export interface IBuildingTakeoff {
  questions: string[];
  scope: TBuildingScope;
  apartments: IBuildingApartment[];
  publicLines: IBuildingPublicLine[];
}
