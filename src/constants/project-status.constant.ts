export const PROJECT_STATUS_IDS = {
  NOT_STARTED: '6502a045-2a7d-4bc8-8ba1-36eaedc49a10',
  IN_PROGRESS: '6502a045-2a7d-4bc8-8ba1-36eaedc49a11',
  APPROVED_UPGRADE: '6502a045-2a7d-4bc8-8ba1-36eaedc49a12',
  APPROVED_STANDARD: '6502a045-2a7d-4bc8-8ba1-36eaedc49a13',
  NO_AIR_CONDITIONING: '6502a045-2a7d-4bc8-8ba1-36eaedc49a14',
} as const;
export const FIXED_PROJECT_STATUSES = [
  { id: PROJECT_STATUS_IDS.NOT_STARTED, name: 'טרם פנינו', position: 0 },
  { id: PROJECT_STATUS_IDS.IN_PROGRESS, name: 'בטיפול', position: 1 },
  {
    id: PROJECT_STATUS_IDS.APPROVED_UPGRADE,
    name: 'מאושר – שדרוג',
    position: 2,
  },
  {
    id: PROJECT_STATUS_IDS.APPROVED_STANDARD,
    name: 'מאושר – סטנדרט',
    position: 3,
  },
  {
    id: PROJECT_STATUS_IDS.NO_AIR_CONDITIONING,
    name: 'לא לוקח מיזוג',
    position: 4,
  },
] as const;
export const PROJECT_STATUS_MIGRATION_MESSAGE =
  'The five fixed project statuses are not configured. Apply the ac-approval-five-project-statuses migration.';
// Retired statuses keep their IDs so historical transitions still resolve.
export const ARCHIVED_PROJECT_STATUS_IDS = {
  WAITING_FOR_RESPONSE: '6502a045-2a7d-4bc8-8ba1-36eaedc49a06',
  ON_HOLD: '6502a045-2a7d-4bc8-8ba1-36eaedc49a03',
} as const;
// Historical waiting reasons stay on archived transitions; no active status asks for one.
export const WAITING_REASON_SOURCE_STATUS_IDS: readonly string[] = [
  ARCHIVED_PROJECT_STATUS_IDS.WAITING_FOR_RESPONSE,
  ARCHIVED_PROJECT_STATUS_IDS.ON_HOLD,
];
export const REASON_REQUIRED_PROJECT_STATUS_IDS: readonly string[] = [];
