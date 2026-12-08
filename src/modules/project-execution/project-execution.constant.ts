/** Payment stages of a building and the work items that must be done before each one is billable (prototype EXEC_DEFAULT). */
export const EXECUTION_STAGES = [
  { id: 's1', name: 'צנרות', pct: 10, items: ['el', 'plumb', 'pout', 'pin'] },
  { id: 's2', name: 'מאיידים', pct: 40, items: ['evw', 'evh'] },
  { id: 's3', name: 'מעבים', pct: 30, items: ['th', 'fan', 'cond'] },
  { id: 's4', name: 'גרילים', pct: 15, items: ['box', 'svc', 'gr'] },
  { id: 's5', name: 'הפעלה ומסירה', pct: 5, items: ['run', 'hand'] },
] as const;

export const EXECUTION_ITEM_KEYS: string[] = EXECUTION_STAGES.flatMap(
  (stage) => [...stage.items],
);

export const EXECUTION_STATES = ['done', 'na'] as const;
export type ExecutionStateType = (typeof EXECUTION_STATES)[number];
