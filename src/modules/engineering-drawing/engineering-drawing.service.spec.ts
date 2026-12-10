import {
  ConflictException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';

import {
  DRAWING_CHECKLIST,
  type DrawingEvent,
  type EngineeringDrawing,
} from './engineering-drawing.constant';

import { PERMISSIONS } from '@Constants/authorization.constant';
import { Project } from '@Modules/project/entities/project.entity';
import type { PlanTaskSyncService } from './plan-task-sync.service';
import type { IDriveTreeFile } from '@Interfaces/google-drive.interface';
import { EngineeringDrawingService } from './engineering-drawing.service';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { AppSettingService } from '@Modules/app-setting/app-setting.service';
import { ActivityLogService } from '@Modules/activity-log/activity-log.service';
import type { EngineeringDrawingRepository } from './engineering-drawing.repository';
import type { ProjectDriveService } from '@Modules/project-drive/project-drive.service';
import type { DatabaseTransactionService } from '@Providers/database/database-transaction.service';
import type { ProjectMilestoneTriggerService } from '@Modules/project-bill/project-milestone-trigger.service';

const engineer = {
  id: 'engineer',
  permissions: [PERMISSIONS.EXECUTION_PLANS_SUBMIT],
} as IAuthorizedUser;
const lead = {
  id: 'lead',
  permissions: [PERMISSIONS.EXECUTION_PLANS_APPROVE],
} as IAuthorizedUser;
const treeFiles = (kinds: string[]): IDriveTreeFile[] =>
  kinds.map((kind, index) => ({
    id: `${kind}-id`,
    name: `plan.${kind}`,
    mimeType: 'application/octet-stream',
    isFolder: false,
    size: 1,
    modifiedTime: new Date(Date.UTC(2026, 11, 1 + index)),
    webViewLink: `https://drive/${kind}`,
    folderPath: kind === 'dwg' ? 'DWG+REVIT' : kind.toUpperCase(),
    md5Checksum: null,
  }));
function setup() {
  let current: EngineeringDrawing | undefined;
  const repo = {
    list: jest.fn(() => Promise.resolve(current ? [current] : [])),
    hasFile: jest.fn().mockResolvedValue(false),
    insert: jest.fn((_project: string, drawing: EngineeringDrawing) => {
      current = drawing;
    }),
    attachFile: jest.fn(
      (
        _id: string,
        file: {
          driveId: string;
          driveVersion: string;
          fileName: string;
          submitterId: string;
        },
        _content: Buffer,
        event: DrawingEvent,
      ) => {
        if (current)
          current = {
            ...current,
            ...file,
            status: event.status,
            events: [...current.events, event],
          };
      },
    ),
    advance: jest.fn(
      (
        _id: string,
        event: DrawingEvent,
        _transaction: unknown,
        patch: Partial<EngineeringDrawing> = {},
      ) => {
        if (current)
          current = {
            ...current,
            ...patch,
            status: event.status,
            events: [...current.events, event],
          };
      },
    ),
    patch: jest.fn(
      (
        _id: string,
        patch: Partial<EngineeringDrawing>,
        event: DrawingEvent | null,
      ) => {
        if (current)
          current = {
            ...current,
            ...patch,
            events: event ? [...current.events, event] : current.events,
          };
      },
    ),
    remove: jest.fn(() => {
      current = undefined;
    }),
  };
  const file = { id: 'file', name: 'plan.pdf', version: '2' };
  const drive = {
    getProjectFileVersion: jest.fn(() => Promise.resolve(file)),
    downloadProjectFile: jest.fn().mockResolvedValue(Buffer.from('%PDF-1.7')),
    listProjectFiles: jest.fn(() =>
      Promise.resolve(treeFiles(['dwg', 'zip', 'pdf'])),
    ),
  };
  const tx = {
    lockKey: jest.fn(),
    run: jest.fn((work: (transaction: object) => Promise<unknown>) => work({})),
  };
  const activity = { record: jest.fn().mockResolvedValue({}) };
  const settings = { getByKey: jest.fn().mockResolvedValue(null) };
  const milestones = {
    reach: jest.fn<Promise<number>, [string, string]>().mockResolvedValue(0),
  };
  const planTasks = { sync: jest.fn().mockResolvedValue(0) };
  const service = new EngineeringDrawingService(
    repo as unknown as EngineeringDrawingRepository,
    drive as unknown as ProjectDriveService,
    tx as unknown as DatabaseTransactionService,
    activity as unknown as ActivityLogService,
    settings as unknown as AppSettingService,
    milestones as unknown as ProjectMilestoneTriggerService,
    planTasks as unknown as PlanTaskSyncService,
  );
  return {
    repo,
    drive,
    service,
    file,
    activity,
    settings,
    milestones,
    planTasks,
  };
}
describe('Engineering drawing review', () => {
  beforeEach(() =>
    jest
      .spyOn(Project, 'findByPk')
      .mockResolvedValue({ id: 'project' } as Project),
  );
  afterEach(() => jest.restoreAllMocks());
  it('checks the Drive revision on both sides of the snapshot download', async () => {
    const { service, drive, file, repo } = setup();
    drive.getProjectFileVersion
      .mockResolvedValueOnce(file)
      .mockResolvedValueOnce({ ...file, version: '3' });
    await expect(
      service.submit(
        'project',
        { driveFileId: file.id, previousVersion: 0 },
        engineer,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(repo.insert).not.toHaveBeenCalled();
  });
  it('rejects approval by the submitter and decisions on old drawing revisions', async () => {
    const { service, file } = setup();
    const drawing = await service.submit(
      'project',
      { driveFileId: file.id, previousVersion: 0 },
      engineer,
    );
    await expect(
      service.decide(
        'project',
        drawing.id,
        { action: 'approve' },
        { ...lead, id: engineer.id },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await service.decide(
      'project',
      drawing.id,
      { action: 'return', note: 'revise' },
      lead,
    );
    file.version = '3';
    await service.submit(
      'project',
      { driveFileId: file.id, previousVersion: 1 },
      engineer,
    );
    await expect(
      service.decide('project', drawing.id, { action: 'approve' }, lead),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('preserves a single manual send and binds the final checklist to the customer-approved PDF', async () => {
    const { service, file, repo } = setup();
    const drawing = await service.submit(
      'project',
      { driveFileId: file.id, previousVersion: 0 },
      engineer,
    );
    await expect(
      service.decide('project', drawing.id, { action: 'accept' }, engineer),
    ).rejects.toBeInstanceOf(ConflictException);
    await service.decide('project', drawing.id, { action: 'approve' }, lead);
    for (let n = 0; n < 2; n++)
      await service.decide(
        'project',
        drawing.id,
        { action: 'send', recipient: 'architect' },
        engineer,
      );
    expect(repo.advance).toHaveBeenCalledTimes(2);
    await service.decide('project', drawing.id, { action: 'accept' }, engineer);
    await expect(
      service.decide(
        'project',
        drawing.id,
        { action: 'complete', checks: [] },
        engineer,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    const completed = await service.decide(
      'project',
      drawing.id,
      { action: 'complete', checks: drawing.checklist },
      engineer,
    );
    expect(completed.status).toBe('complete');
    expect(completed.events.at(-1)).toMatchObject({
      actorId: engineer.id,
      checks: drawing.checklist,
    });
  });

  it('stores a new plan without linking it to any order', async () => {
    const { service, repo, file } = setup();
    const drawing = await service.submit(
      'project',
      { driveFileId: file.id, previousVersion: 0 },
      engineer,
    );
    expect(drawing.quotationId).toBeNull();
    expect(drawing.quotationVersion).toBeNull();
    expect(repo.insert).toHaveBeenCalled();
  });
  it('treats a plan as approved only after a manager approved it', async () => {
    const { service, file } = setup();
    const drawing = await service.submit(
      'project',
      { driveFileId: file.id, previousVersion: 0 },
      engineer,
    );
    await expect(
      service.assertApprovedForFile('project', file.id),
    ).rejects.toBeInstanceOf(ConflictException);
    await service.decide('project', drawing.id, { action: 'approve' }, lead);
    await expect(
      service.assertApprovedForFile('project', file.id),
    ).resolves.toMatchObject({ id: drawing.id, status: 'ready' });
    await expect(
      service.assertApprovedForFile('project', 'other-file'),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('rejects an approved plan whose Drive file changed since approval', async () => {
    const { service, drive, file } = setup();
    const drawing = await service.submit(
      'project',
      { driveFileId: file.id, previousVersion: 0 },
      engineer,
    );
    await service.decide('project', drawing.id, { action: 'approve' }, lead);
    drive.getProjectFileVersion.mockResolvedValueOnce({
      ...file,
      version: '9',
    });
    await expect(
      service.assertApprovedForFile('project', file.id),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('writes each plan step to the project activity log', async () => {
    const { service, file, activity } = setup();
    const plan = await service.submit(
      'project',
      { driveFileId: file.id, previousVersion: 0 },
      engineer,
    );
    await service.decide(
      'project',
      plan.id,
      { action: 'return', note: 'חסר ניקוז' },
      lead,
    );
    const entries = activity.record.mock.calls.map(
      ([entry]: [Record<string, unknown>]) => entry,
    );
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      entityType: 'plan',
      projectId: 'project',
      actorId: engineer.id,
    });
    expect(entries[0].text).toContain('הוגשה לבדיקה');
    expect(entries[1].text).toContain('הוחזרה לתיקון');
    expect(entries[1].text).toContain('חסר ניקוז');
  });
  it('uses the checklist edited in settings for a new plan, and the default when it is empty', async () => {
    const { service, settings, file } = setup();
    settings.getByKey.mockResolvedValueOnce({
      value: ['בדיקה א', '  ', 'בדיקה ב'],
    });
    const edited = await service.submit(
      'project',
      { driveFileId: file.id, previousVersion: 0 },
      engineer,
    );
    expect(edited.checklist).toEqual(['בדיקה א', 'בדיקה ב']);

    const other = setup();
    other.settings.getByKey.mockResolvedValueOnce({ value: [] });
    const fallback = await other.service.start('project', engineer);
    expect(fallback.checklist.length).toBeGreaterThan(2);
    expect(fallback.checklist).not.toContain('בדיקה א');
  });
  it('opens a plan before any file exists and attaches the file later', async () => {
    const { service, repo, file } = setup();
    const plan = await service.start('project', engineer);
    expect(plan).toMatchObject({
      status: 'planning',
      version: 1,
      driveId: null,
    });
    await expect(service.start('project', engineer)).resolves.toMatchObject({
      id: plan.id,
    });
    expect(repo.insert).toHaveBeenCalledTimes(1);
    const submitted = await service.submit(
      'project',
      { driveFileId: file.id, previousVersion: 0 },
      engineer,
    );
    expect(submitted).toMatchObject({
      id: plan.id,
      status: 'review',
      driveId: file.id,
    });
    expect(repo.attachFile).toHaveBeenCalledTimes(1);
    await expect(service.start('project', engineer)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
  it('marks collection stages reached when a plan is approved and when it goes to execution', async () => {
    const { service, file, milestones } = setup();
    const plan = await service.submit(
      'project',
      { driveFileId: file.id, previousVersion: 0 },
      engineer,
    );
    await service.decide('project', plan.id, { action: 'approve' }, lead);
    expect(milestones.reach.mock.calls.map((call) => call[1])).toEqual([
      'plans',
    ]);
    await service.decide(
      'project',
      plan.id,
      { action: 'send', recipient: 'client' },
      engineer,
    );
    await service.decide('project', plan.id, { action: 'accept' }, engineer);
    await service.decide(
      'project',
      plan.id,
      { action: 'complete', checks: [...DRAWING_CHECKLIST] },
      engineer,
    );
    await service.decide('project', plan.id, { action: 'execute' }, engineer);
    expect(milestones.reach.mock.calls.map((call) => call[1])).toEqual([
      'plans',
      'exec',
    ]);
  });
  it('sends an approved plan to execution and then allows a new version', async () => {
    const { service, file } = setup();
    const plan = await service.submit(
      'project',
      { driveFileId: file.id, previousVersion: 0 },
      engineer,
    );
    await service.decide('project', plan.id, { action: 'approve' }, lead);
    await service.decide(
      'project',
      plan.id,
      { action: 'send', recipient: 'client' },
      engineer,
    );
    await service.decide('project', plan.id, { action: 'accept' }, engineer);
    await expect(
      service.decide('project', plan.id, { action: 'execute' }, engineer),
    ).rejects.toBeInstanceOf(ConflictException);
    await service.decide(
      'project',
      plan.id,
      { action: 'complete', checks: [...DRAWING_CHECKLIST] },
      engineer,
    );
    await expect(
      service.decide('project', plan.id, { action: 'execute' }, engineer),
    ).resolves.toMatchObject({ status: 'executing' });
    await expect(service.start('project', engineer)).resolves.toMatchObject({
      status: 'planning',
      version: 2,
    });
  });
  async function executableFlow(setupResult: ReturnType<typeof setup>) {
    const { service, file } = setupResult;
    const plan = await service.submit(
      'project',
      { driveFileId: file.id, previousVersion: 0, note: 'עברתי על הרשימה' },
      engineer,
    );
    await service.decide('project', plan.id, { action: 'approve' }, lead);
    await service.decide(
      'project',
      plan.id,
      { action: 'send', recipient: 'client' },
      engineer,
    );
    await service.decide('project', plan.id, { action: 'accept' }, engineer);
    await service.decide(
      'project',
      plan.id,
      { action: 'complete', checks: [...DRAWING_CHECKLIST] },
      engineer,
    );
    return plan;
  }
  it('stores the worker review note and the client file snapshot', async () => {
    const setupResult = setup();
    const plan = await executableFlow(setupResult);
    const [saved] = await setupResult.repo.list();
    expect(saved.review).toMatchObject({ note: 'עברתי על הרשימה' });
    expect(saved.clientSnapshot).toMatchObject({ pdf: { id: 'pdf-id' } });
    expect(plan.id).toBe(saved.id);
  });
  it('blocks sending to execution until the DWG and ZIP exist, then records the send', async () => {
    const setupResult = setup();
    const { service, drive } = setupResult;
    drive.listProjectFiles.mockResolvedValue(treeFiles(['pdf']));
    const plan = await executableFlow(setupResult);
    await expect(
      service.decide(
        'project',
        plan.id,
        { action: 'execute', recipient: 'ביצוע' },
        engineer,
      ),
    ).rejects.toThrow('חסר: DWG, ZIP');
    drive.listProjectFiles.mockResolvedValue(treeFiles(['dwg', 'zip', 'pdf']));
    const done = await service.decide(
      'project',
      plan.id,
      { action: 'execute', recipient: 'ביצוע', note: 'גרסה ראשונה' },
      engineer,
    );
    expect(done.sends).toHaveLength(1);
    expect(done.sends[0]).toMatchObject({ to: 'ביצוע', note: 'גרסה ראשונה' });
    expect(done.execSnapshot).toMatchObject({
      dwg: { id: 'dwg-id' },
      zip: { id: 'zip-id' },
    });
  });
  it('freezes a plan sent to execution: a changed Drive file becomes drift until it is acknowledged', async () => {
    const setupResult = setup();
    const { service, drive } = setupResult;
    const plan = await executableFlow(setupResult);
    await service.decide(
      'project',
      plan.id,
      { action: 'execute', recipient: 'ביצוע' },
      engineer,
    );
    const changed = treeFiles(['dwg', 'zip', 'pdf']);
    changed[0] = { ...changed[0], id: 'dwg-new', name: 'plan-v2.dwg' };
    drive.listProjectFiles.mockResolvedValue(changed);
    const synced = await service.syncFiles('project', plan.id, engineer);
    expect(synced.driveDrift).toHaveLength(1);
    expect(synced.driveDrift?.[0]).toMatchObject({
      slot: 'dwg',
      title: 'plan-v2.dwg',
      sent: 'plan.dwg',
    });
    expect(synced.files.dwg?.id).toBe('dwg-id');
    await expect(
      service.acknowledgeDrift('project', plan.id, engineer),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const acked = await service.acknowledgeDrift('project', plan.id, lead);
    expect(acked.driveDrift).toBeNull();
    expect(acked.files.dwg?.id).toBe('dwg-new');
    expect(acked.driftAcks).toHaveLength(1);
  });
  it('syncs Drive files into an open plan and keeps the replaced file in the history', async () => {
    const { service, drive } = setup();
    const plan = await service.start('project', engineer);
    const first = await service.syncFiles('project', plan.id, engineer);
    expect(Object.keys(first.files).sort()).toEqual(['dwg', 'pdf', 'zip']);
    const next = treeFiles(['pdf']);
    next[0] = { ...next[0], id: 'pdf-2', name: 'plan2.pdf' };
    drive.listProjectFiles.mockResolvedValue(next);
    const second = await service.syncFiles('project', plan.id, engineer);
    expect(second.files.pdf?.id).toBe('pdf-2');
    expect(second.fileHistory.map((f) => f.id)).toEqual(['pdf-id']);
  });
  it('saves ticked checklist items only at the checklist stage and only known items', async () => {
    const { service, file } = setup();
    const plan = await service.submit(
      'project',
      { driveFileId: file.id, previousVersion: 0 },
      engineer,
    );
    await expect(
      service.saveChecks('project', plan.id, [DRAWING_CHECKLIST[0]], engineer),
    ).rejects.toBeInstanceOf(ConflictException);
    await service.decide('project', plan.id, { action: 'approve' }, lead);
    await service.decide(
      'project',
      plan.id,
      { action: 'skip_client' },
      engineer,
    );
    await expect(
      service.saveChecks('project', plan.id, ['לא ברשימה'], engineer),
    ).rejects.toBeInstanceOf(BadRequestException);
    const saved = await service.saveChecks(
      'project',
      plan.id,
      [DRAWING_CHECKLIST[0]],
      engineer,
    );
    expect(saved.checks).toEqual([DRAWING_CHECKLIST[0]]);
  });
  it('returns notes from the checklist stage and lets them be fixed back to the checklist', async () => {
    const { service, file } = setup();
    const plan = await service.submit(
      'project',
      { driveFileId: file.id, previousVersion: 0 },
      engineer,
    );
    await service.decide('project', plan.id, { action: 'approve' }, lead);
    await service.decide(
      'project',
      plan.id,
      { action: 'skip_client' },
      engineer,
    );
    await expect(
      service.decide('project', plan.id, { action: 'reject' }, engineer),
    ).rejects.toBeInstanceOf(BadRequestException);
    await service.decide(
      'project',
      plan.id,
      { action: 'reject', note: 'חסר מעבה' },
      engineer,
    );
    await expect(
      service.decide('project', plan.id, { action: 'fixed' }, engineer),
    ).resolves.toMatchObject({ status: 'accepted' });
  });
  it('refuses "fixed" for a plan the manager returned before any approval', async () => {
    const { service, file } = setup();
    const plan = await service.submit(
      'project',
      { driveFileId: file.id, previousVersion: 0 },
      engineer,
    );
    await service.decide(
      'project',
      plan.id,
      { action: 'return', note: 'לתקן' },
      lead,
    );
    await expect(
      service.decide('project', plan.id, { action: 'fixed' }, engineer),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('cancels a plan that never went to execution and refuses one that did', async () => {
    const setupResult = setup();
    const { service, repo } = setupResult;
    const first = await service.start('project', engineer);
    await service.cancel('project', first.id, engineer);
    expect(repo.remove).toHaveBeenCalledTimes(1);
    const plan = await executableFlow(setupResult);
    await service.decide(
      'project',
      plan.id,
      { action: 'execute', recipient: 'ביצוע' },
      engineer,
    );
    await expect(
      service.cancel('project', plan.id, engineer),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('resends a sent plan to the client and keeps one more event', async () => {
    const { service, file } = setup();
    const plan = await service.submit(
      'project',
      { driveFileId: file.id, previousVersion: 0 },
      engineer,
    );
    await service.decide('project', plan.id, { action: 'approve' }, lead);
    await service.decide(
      'project',
      plan.id,
      { action: 'send', recipient: 'client' },
      engineer,
    );
    const again = await service.decide(
      'project',
      plan.id,
      { action: 'resend', recipient: 'client 2' },
      engineer,
    );
    expect(again.status).toBe('sent');
    expect(again.events.filter((e) => e.status === 'sent')).toHaveLength(2);
  });
});
