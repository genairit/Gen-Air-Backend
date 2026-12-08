export const PROJECT_MILESTONE = {
  MAX_COUNT: 20,
  LABEL_MAX_LENGTH: 100,
  PERCENT_PATTERN: /^(?:100(?:\.0{1,2})?|\d{1,2}(?:\.\d{1,2})?)$/,
} as const;

/** When a stage falls due (prototype MS_TRIG). */
export const MILESTONE_TRIGGERS = [
  'sign',
  'plans',
  'exec',
  'supply',
  'end',
  'manual',
] as const;
export type MilestoneTriggerType = (typeof MILESTONE_TRIGGERS)[number];
