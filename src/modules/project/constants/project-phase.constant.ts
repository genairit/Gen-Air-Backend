export const PROJECT_PHASES = {
  NOT_STARTED: 'not_started',
  PLANNING: 'planning',
  EXECUTION: 'execution',
  DONE: 'done',
} as const;

export type ProjectPhaseType =
  (typeof PROJECT_PHASES)[keyof typeof PROJECT_PHASES];

export const PROJECT_PHASE_VALUES: ProjectPhaseType[] =
  Object.values(PROJECT_PHASES);
