export const TRASH_KINDS = {
  CUSTOMER: 'customer',
  PROJECT: 'project',
  QUOTATION: 'quotation',
  TASK: 'task',
} as const;

export type TrashKindType = (typeof TRASH_KINDS)[keyof typeof TRASH_KINDS];

/** Only these tables can be listed or restored; the table and title column come from here, never from the request. */
export const TRASH_SOURCES: Record<
  TrashKindType,
  { table: string; title: string }
> = {
  customer: { table: 'customers', title: 'name' },
  project: { table: 'projects', title: 'name' },
  quotation: { table: 'quotations', title: 'number' },
  task: { table: 'tasks', title: 'title' },
};

export const TRASH_MAX_ROWS = 200;
