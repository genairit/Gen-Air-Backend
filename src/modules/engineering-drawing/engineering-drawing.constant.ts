export const DRAWING_TRANSITIONS = {
  approve: { from: ['review'], to: 'ready' },
  return: { from: ['review'], to: 'returned' },
  send: { from: ['ready'], to: 'sent' },
  /** Sent again to the client (same status, one more event). */
  resend: { from: ['sent'], to: 'sent' },
  /** The client / architect approved without the app sending the plan. */
  skip_client: { from: ['ready'], to: 'accepted' },
  correct: { from: ['sent'], to: 'returned' },
  accept: { from: ['sent'], to: 'accepted' },
  /** Notes found in the checklist stage or after the engineering approval. */
  reject: { from: ['accepted', 'complete'], to: 'returned' },
  /** The notes were fixed: back to the checklist stage. */
  fixed: { from: ['returned'], to: 'accepted' },
  complete: { from: ['accepted'], to: 'complete' },
  execute: { from: ['complete'], to: 'executing' },
} as const;

export type DrawingAction = keyof typeof DRAWING_TRANSITIONS;
/** `planning` is the state before any file was submitted. */
export type DrawingStatus =
  | 'planning'
  | (typeof DRAWING_TRANSITIONS)[DrawingAction]['from'][number]
  | (typeof DRAWING_TRANSITIONS)[DrawingAction]['to'];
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
  hasDrift: boolean;
  projectName: string;
  submitterName: string;
  updatedAt: string | null;
  parentProjectId: string | null;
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
/** File slots of a plan: the plan is drawn outside and lives in the project's Drive folders. */
export const PLAN_FILE_SLOTS = ['dwg', 'rvt', 'pdf', 'zip'] as const;
export type PlanFileSlot = (typeof PLAN_FILE_SLOTS)[number];
export interface PlanFile {
  id: string;
  at: string;
  by: string;
  url: string;
  ver: number;
  title: string;
  folder: string;
  modified: string;
}
export type PlanFiles = Partial<Record<PlanFileSlot, PlanFile>>;
/** What the client saw / what execution got: file id and last modification per kind. */
export type PlanSnapshot = Partial<
  Record<PlanFileSlot, { id: string; title: string; modified: string }>
>;
export interface PlanDrift {
  id: string;
  url: string;
  sent: string;
  title: string;
  folder: string;
  modified: string;
  slot: PlanFileSlot;
}
export interface PlanDriftAck {
  at: string;
  by: string;
  items: PlanDrift[];
}
export interface PlanReview {
  at: string;
  by: string;
  note: string;
  items: string[];
}
export interface PlanSend {
  at: string;
  by: string;
  to: string;
  note: string;
  files: { title: string; url: string }[];
}
export interface EngineeringDrawing {
  id: string;
  version: number;
  files: PlanFiles;
  /** Checklist items the worker ticked so far. */
  checks: string[];
  sends: PlanSend[];
  submitterId: string;
  checklist: string[];
  status: DrawingStatus;
  driveId: string | null;
  events: DrawingEvent[];
  fileName: string | null;
  fileHistory: PlanFile[];
  review: PlanReview | null;
  driftAcks: PlanDriftAck[];
  quotationId: string | null;
  driveVersion: string | null;
  driveDrift: PlanDrift[] | null;
  quotationVersion: number | null;
  execSnapshot: PlanSnapshot | null;
  clientSnapshot: PlanSnapshot | null;
}
/** Statuses reached only after a manager approved the plan. */
export const APPROVED_DRAWING_STATUSES: readonly DrawingStatus[] = [
  'ready',
  'sent',
  'accepted',
  'complete',
  'executing',
];

/** The plan data a brand new plan version starts with. */
export const blankPlanData = (): Pick<
  EngineeringDrawing,
  | 'files'
  | 'fileHistory'
  | 'checks'
  | 'review'
  | 'clientSnapshot'
  | 'execSnapshot'
  | 'driveDrift'
  | 'driftAcks'
  | 'sends'
> => ({
  files: {},
  fileHistory: [],
  checks: [],
  review: null,
  clientSnapshot: null,
  execSnapshot: null,
  driveDrift: null,
  driftAcks: [],
  sends: [],
});
