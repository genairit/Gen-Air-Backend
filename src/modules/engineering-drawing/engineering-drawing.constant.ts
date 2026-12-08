export const DRAWING_TRANSITIONS = {
  approve: { from: 'review', to: 'ready' },
  return: { from: 'review', to: 'returned' },
  send: { from: 'ready', to: 'sent' },
  correct: { from: 'sent', to: 'returned' },
  accept: { from: 'sent', to: 'accepted' },
  complete: { from: 'accepted', to: 'complete' },
} as const;

export type DrawingAction = keyof typeof DRAWING_TRANSITIONS;
export type DrawingStatus = (typeof DRAWING_TRANSITIONS)[DrawingAction][
  'from' | 'to'];
export const DRAWING_CHECKLIST = [
  'יחידות מיזוג',
  'מעבה',
  'הנמכות',
  'הנמכה כללית',
  'תרמוסטטים',
  'אוורור מטבח וחדרי רחצה ללא חלון',
  'חשמל וניקוז',
  'מעבר אוויר חוזר',
  'מעבר צמ״א להתקן ממ״ד',
  'פתחים והערות מיוחדות',
];

export interface DrawingListEntry {
  id: string;
  status: string;
  version: number;
  projectId: string;
  projectName: string;
  submitterName: string;
  updatedAt: string | null;
}

export interface DrawingEvent {
  at: string;
  note: string;
  actorId: string;
  checks: string[];
  actorName: string;
  recipient: string;
  status: DrawingStatus;
}
export interface EngineeringDrawing {
  id: string;
  version: number;
  driveId: string;
  fileName: string;
  submitterId: string;
  checklist: string[];
  driveVersion: string;
  status: DrawingStatus;
  events: DrawingEvent[];
  quotationId: string | null;
  quotationVersion: number | null;
}
/** Statuses reached only after a manager approved the plan. */
export const APPROVED_DRAWING_STATUSES: readonly DrawingStatus[] = [
  'ready',
  'sent',
  'accepted',
  'complete',
];
