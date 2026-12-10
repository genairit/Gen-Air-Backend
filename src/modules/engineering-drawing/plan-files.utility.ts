import {
  type PlanFile,
  type PlanDrift,
  type PlanFiles,
  PLAN_FILE_SLOTS,
  type PlanFileSlot,
  type PlanSnapshot,
  type DrawingStatus,
} from './engineering-drawing.constant';

import type { IDriveTreeFile } from '@Interfaces/google-drive.interface';

/** Where each kind of plan file lives: the file name pattern and the top Drive folder it is kept in. */
const SLOT_RULES: Record<PlanFileSlot, { file: RegExp; folder: RegExp }> = {
  dwg: { file: /\.(dwg|dxf)$/i, folder: /dwg|revit/i },
  rvt: { file: /\.(rvt|rfa|rte)$/i, folder: /dwg|revit/i },
  pdf: { file: /\.pdf$/i, folder: /pdf/i },
  zip: { file: /\.(zip|rar|7z)$/i, folder: /zip/i },
};

const topFolder = (folderPath: string) =>
  folderPath.split('/').find((part) => part.trim() !== '') ?? '';

const modifiedOf = (file: IDriveTreeFile) =>
  file.modifiedTime ? new Date(file.modifiedTime).toISOString() : '';

/** The newest matching file per slot, read from the plan folders of the project tree. */
export function scanPlanFiles(
  tree: IDriveTreeFile[],
): Partial<Record<PlanFileSlot, Omit<PlanFile, 'at' | 'by' | 'ver'>>> {
  const found: Partial<
    Record<PlanFileSlot, Omit<PlanFile, 'at' | 'by' | 'ver'>>
  > = {};
  for (const slot of PLAN_FILE_SLOTS) {
    const rule = SLOT_RULES[slot];
    const best = tree
      .filter(
        (file) =>
          !file.isFolder &&
          rule.file.test(file.name) &&
          rule.folder.test(topFolder(file.folderPath)),
      )
      .sort((a, b) => modifiedOf(b).localeCompare(modifiedOf(a)))[0];
    if (best)
      found[slot] = {
        id: best.id,
        title: best.name,
        url:
          best.webViewLink ?? `https://drive.google.com/file/d/${best.id}/view`,
        folder: topFolder(best.folderPath),
        modified: modifiedOf(best),
      };
  }
  return found;
}

export type FoundPlanFiles = ReturnType<typeof scanPlanFiles>;

export interface PlanSyncResult {
  files: PlanFiles;
  /** Human readable changes, used for the plan log. Empty when nothing changed. */
  changed: string[];
  fileHistory: PlanFile[];
  driveDrift: PlanDrift[] | null;
}

const SLOT_LABELS: Record<PlanFileSlot, string> = {
  dwg: 'DWG',
  rvt: 'Revit',
  pdf: 'PDF',
  zip: 'ZIP',
};
export const planSlotLabel = (slot: PlanFileSlot) => SLOT_LABELS[slot];

const driftKey = (drift: PlanDrift[] | null) =>
  JSON.stringify((drift ?? []).map((d) => [d.slot, d.title, d.modified]));

/**
 * Takes the newest Drive files into an open plan. A plan sent to execution is frozen: a change in
 * Drive is not taken in, it is reported as drift instead (Revit files are not part of the package).
 */
export function syncPlanFiles(
  plan: {
    status: DrawingStatus;
    version: number;
    files: PlanFiles;
    fileHistory: PlanFile[];
    driveDrift: PlanDrift[] | null;
  },
  found: FoundPlanFiles,
  actor: string,
  now = new Date(),
): PlanSyncResult {
  const files: PlanFiles = { ...plan.files };
  if (plan.status === 'executing') {
    const drift = PLAN_FILE_SLOTS.filter((slot) => slot !== 'rvt').flatMap(
      (slot): PlanDrift[] => {
        const next = found[slot];
        const sent = files[slot];
        if (!next) return [];
        const differs =
          !sent ||
          next.id !== sent.id ||
          (sent.modified !== '' &&
            next.modified !== '' &&
            sent.modified !== next.modified);
        return differs
          ? [
              {
                slot,
                id: next.id,
                url: next.url,
                title: next.title,
                folder: next.folder,
                modified: next.modified,
                sent: sent?.title ?? '',
              },
            ]
          : [];
      },
    );
    const same = driftKey(drift) === driftKey(plan.driveDrift);
    return {
      files,
      fileHistory: plan.fileHistory,
      driveDrift: drift.length > 0 ? drift : null,
      changed:
        drift.length === 0 || same
          ? []
          : drift.map((d) => `${planSlotLabel(d.slot)} ${d.title}`),
    };
  }
  let fileHistory = plan.fileHistory;
  const changed: string[] = [];
  for (const slot of PLAN_FILE_SLOTS) {
    const next = found[slot];
    const current = files[slot];
    if (!next) continue;
    if (next.id !== current?.id) {
      if (current) fileHistory = [...fileHistory, current].slice(-30);
      files[slot] = {
        ...next,
        at: now.toISOString(),
        by: actor,
        ver: plan.version,
      };
      changed.push(`${planSlotLabel(slot)}: ${next.title}`);
    } else if (
      current &&
      next.modified !== '' &&
      next.modified !== current.modified
    ) {
      files[slot] = { ...current, modified: next.modified };
      if (current.modified)
        changed.push(`${planSlotLabel(slot)} עודכן: ${next.title}`);
    }
  }
  return { files, fileHistory, driveDrift: null, changed };
}

export const snapshotPlanFiles = (files: PlanFiles): PlanSnapshot =>
  Object.fromEntries(
    (['dwg', 'pdf', 'zip'] as const)
      .filter((slot) => files[slot])
      .map((slot) => {
        const file = files[slot] as PlanFile;
        return [
          slot,
          { id: file.id, title: file.title, modified: file.modified },
        ];
      }),
  );

/** True when the PDF or DWG differs from what the client saw. */
export const filesChangedSince = (
  files: PlanFiles,
  snapshot: PlanSnapshot | null,
) =>
  !!snapshot &&
  (['dwg', 'pdf'] as const).some((slot) => {
    const before = snapshot[slot];
    const now = files[slot];
    return (
      (before?.id ?? '') !== (now?.id ?? '') ||
      (!!before?.modified &&
        !!now?.modified &&
        before.modified !== now.modified)
    );
  });

/** What blocks the next step; the same rules as the prototype's planMissing, for the files. */
export function missingForExecution(files: PlanFiles): string[] {
  const missing: string[] = [];
  if (!files.dwg) missing.push('DWG');
  if (!files.zip) missing.push('ZIP');
  return missing;
}
