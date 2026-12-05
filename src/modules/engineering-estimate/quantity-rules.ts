import Decimal from 'decimal.js';

export const ENGINEERING_QUANTITY_RULES_VERSION = '2026-12-03.v2';

export const ESTIMATE_ACCESSORY = {
  installationControl: 'IN-TH',
  thermostat: 'TH-01',
  remote: 'RC-01',
  branch: 'BR-01',
  pipe: 'IN-PI',
  shelterGrille: 'IN-GM',
  manifold: 'DU-MR',
} as const;

const DUCT_ALLOWANCE = 1.3;
const DUCT_METRES_PER_BEND = 1;

export const ENGINEERING_EQUIPMENT = {
  MINI_CENTRAL: 'mini-central',
  VRF_WALL: 'vrf-wall',
  VRF_CONCEALED: 'vrf-concealed',
  VRF_CASSETTE: 'vrf-cassette',
  VRF_OUTDOOR: 'vrf-outdoor',
  OTHER: 'other',
} as const;

export type EngineeringEquipmentType =
  (typeof ENGINEERING_EQUIPMENT)[keyof typeof ENGINEERING_EQUIPMENT];

export const ESTIMATE_DISTRIBUTION_KIND = {
  NONE: 'none',
  MANIFOLD: 'manifold',
  DUCT: 'duct',
} as const;

interface IEngineeringMeasurements {
  shelterSupply: boolean;
  pipeMetresIncludingRise: number;
  equipment: EngineeringEquipmentType;
  distribution:
    | {
        kind:
          | typeof ESTIMATE_DISTRIBUTION_KIND.NONE
          | typeof ESTIMATE_DISTRIBUTION_KIND.MANIFOLD;
      }
    | {
        kind: typeof ESTIMATE_DISTRIBUTION_KIND.DUCT;
        catalogueCode: string;
        metres: number;
        bends: number;
      };
}

interface IDerivedQuantity {
  quantity: number;
  catalogueCode: string;
}

interface IAccessoryInclusions {
  includesRemote: boolean;
  includesThermostat: boolean;
}

const accessoryCodes: Record<EngineeringEquipmentType, readonly string[]> = {
  [ENGINEERING_EQUIPMENT.MINI_CENTRAL]: [
    ESTIMATE_ACCESSORY.installationControl,
  ],
  [ENGINEERING_EQUIPMENT.VRF_WALL]: [ESTIMATE_ACCESSORY.remote],
  [ENGINEERING_EQUIPMENT.VRF_CONCEALED]: [
    ESTIMATE_ACCESSORY.thermostat,
    ESTIMATE_ACCESSORY.installationControl,
  ],
  [ENGINEERING_EQUIPMENT.VRF_CASSETTE]: [
    ESTIMATE_ACCESSORY.thermostat,
    ESTIMATE_ACCESSORY.installationControl,
  ],
  [ENGINEERING_EQUIPMENT.VRF_OUTDOOR]: [ESTIMATE_ACCESSORY.branch],
  [ENGINEERING_EQUIPMENT.OTHER]: [],
};

export const isAccessoryIncluded = (
  catalogueCode: string,
  equipment: IAccessoryInclusions | null,
): boolean => {
  const includesRemote =
    catalogueCode === ESTIMATE_ACCESSORY.remote &&
    equipment?.includesRemote === true;
  const includesThermostat =
    catalogueCode === ESTIMATE_ACCESSORY.thermostat &&
    equipment?.includesThermostat === true;
  return includesRemote || includesThermostat;
};

const requireMeasurement = (value: number): void => {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError('Measurement must be finite and non-negative');
  }
};

export const deriveEquipmentQuantities = ({
  equipment,
  pipeMetresIncludingRise,
  shelterSupply,
  distribution,
}: IEngineeringMeasurements): IDerivedQuantity[] => {
  requireMeasurement(pipeMetresIncludingRise);

  const pipeMetres = Math.ceil(pipeMetresIncludingRise);
  const quantities = accessoryCodes[equipment].map(
    (catalogueCode): IDerivedQuantity => ({ catalogueCode, quantity: 1 }),
  );
  if (pipeMetres > 0) {
    quantities.push({
      catalogueCode: ESTIMATE_ACCESSORY.pipe,
      quantity: pipeMetres,
    });
  }

  if (shelterSupply) {
    quantities.push({
      catalogueCode: ESTIMATE_ACCESSORY.shelterGrille,
      quantity: 2,
    });
  }

  if (distribution.kind === ESTIMATE_DISTRIBUTION_KIND.MANIFOLD) {
    quantities.push({
      catalogueCode: ESTIMATE_ACCESSORY.manifold,
      quantity: 1,
    });
  }

  if (distribution.kind === ESTIMATE_DISTRIBUTION_KIND.DUCT) {
    requireMeasurement(distribution.metres);
    if (!Number.isSafeInteger(distribution.bends) || distribution.bends < 0) {
      throw new RangeError('Duct bend count must be a non-negative integer');
    }

    const metres = new Decimal(distribution.metres)
      .times(DUCT_ALLOWANCE)
      .plus(distribution.bends * DUCT_METRES_PER_BEND);
    if (metres.gt(0)) {
      quantities.push({
        catalogueCode: distribution.catalogueCode,
        quantity: metres.toNumber(),
      });
    }
  }

  return quantities;
};
