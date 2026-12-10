export const TRASH_KINDS = {
  CUSTOMER: 'customer',
  PROJECT: 'project',
  QUOTATION: 'quotation',
  TASK: 'task',
  CONTACT: 'contact',
  BOQ: 'boq',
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
  contact: { table: 'customer_contacts', title: 'name' },
  boq: { table: 'project_boq_estimates', title: 'name' },
};

/** Parents that must be live before a row can be restored, otherwise it would come back orphaned and unusable. */
export const TRASH_PARENTS: Record<
  TrashKindType,
  { column: string; table: string }[]
> = {
  customer: [],
  project: [{ column: 'customer_id', table: 'customers' }],
  quotation: [{ column: 'customer_id', table: 'customers' }],
  task: [
    { column: 'customer_id', table: 'customers' },
    { column: 'project_id', table: 'projects' },
  ],
  contact: [{ column: 'customer_id', table: 'customers' }],
  boq: [{ column: 'project_id', table: 'projects' }],
};

export const TRASH_MAX_ROWS = 200;
