export const DRAWING_TRANSITIONS = {
  approve: { from: 'review', to: 'ready' },
  return: { from: 'review', to: 'returned' },
  send: { from: 'ready', to: 'sent' },
  correct: { from: 'sent', to: 'returned' },
  accept: { from: 'sent', to: 'accepted' },
  complete: { from: 'accepted', to: 'complete' },
  execute: { from: 'complete', to: 'executing' },
} as const;

export type DrawingAction = keyof typeof DRAWING_TRANSITIONS;
/** `planning` is the state before any file was submitted. */
export type DrawingStatus =
  'planning' | (typeof DRAWING_TRANSITIONS)[DrawingAction]['from' | 'to'];
/** Short Hebrew labels used in the project activity log. */
export const DRAWING_STATUS_LOG_LABELS: Record<DrawingStatus, string> = {
  planning: 'התחלת תכנון',
  review: 'הוגשה לבדיקה',
  ready: 'אושרה, מוכנה לשליחה',
  sent: 'נשלחה ללקוח',
  returned: 'הוחזרה לתיקון',
  accepted: 'אושרה ע״י הלקוח',
  complete: 'הושלמה',
  executing: 'הועברה לביצוע',
};
/** Statuses from which a new plan version may be opened. */
export const REOPENABLE_DRAWING_STATUSES: readonly DrawingStatus[] = [
  'returned',
  'complete',
  'executing',
];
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
  parentProjectId: string | null;
  executionStatus: string | null;
  parentProjectName: string | null;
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
  submitterId: string;
  checklist: string[];
  status: DrawingStatus;
  driveId: string | null;
  events: DrawingEvent[];
  fileName: string | null;
  quotationId: string | null;
  driveVersion: string | null;
  quotationVersion: number | null;
}
/** Statuses reached only after a manager approved the plan. */
export const APPROVED_DRAWING_STATUSES: readonly DrawingStatus[] = [
  'ready',
  'sent',
  'accepted',
  'complete',
  'executing',
];
