export interface IExecutionItemDefinition {
  key: string;
  label: string;
}

export interface IExecutionStageDefinition {
  id: string;
  pct: number;
  name: string;
  items: IExecutionItemDefinition[];
}

/** Payment stages of a building and the work items that must be done before each one is billable (prototype EXEC_DEFAULT). Used until a manager edits the building's own terms. */
export const EXECUTION_STAGES: IExecutionStageDefinition[] = [
  {
    id: 's1',
    name: 'צנרות',
    pct: 10,
    items: [
      { key: 'el', label: 'חשמל לפי תוכנית' },
      { key: 'plumb', label: 'אינסטלציה לפי תוכנית' },
      { key: 'pout', label: 'צנרת חוץ' },
      { key: 'pin', label: 'צנרת פנים' },
    ],
  },
  {
    id: 's2',
    name: 'מאיידים',
    pct: 40,
    items: [
      { key: 'evw', label: 'מאיידים עילים' },
      { key: 'evh', label: 'מאיידים נסתרים' },
    ],
  },
  {
    id: 's3',
    name: 'מעבים',
    pct: 30,
    items: [
      { key: 'th', label: 'טרמוסטטים' },
      { key: 'fan', label: 'מפוחים' },
      { key: 'cond', label: 'מעבים' },
    ],
  },
  {
    id: 's4',
    name: 'גרילים',
    pct: 15,
    items: [
      { key: 'box', label: 'BOX' },
      { key: 'svc', label: 'פתחי שירות' },
      { key: 'gr', label: 'גרילים' },
    ],
  },
  {
    id: 's5',
    name: 'הפעלה ומסירה',
    pct: 5,
    items: [
      { key: 'run', label: 'מוכנות להפעלה' },
      { key: 'hand', label: 'מסירה + שלטים' },
    ],
  },
];

export const EXECUTION_STATES = ['done', 'na'] as const;
export type ExecutionStateType = (typeof EXECUTION_STATES)[number];

export const EXECUTION_ITEM_KEY_PATTERN = /^[a-z0-9]{1,20}$/;
