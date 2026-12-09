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
    advance: jest.fn((_id: string, event: DrawingEvent) => {
      if (current)
        current = {
          ...current,
          status: event.status,
          events: [...current.events, event],
        };
    }),
  };
  const file = { id: 'file', name: 'plan.pdf', version: '2' };
  const drive = {
    getProjectFileVersion: jest.fn(() => Promise.resolve(file)),
    downloadProjectFile: jest.fn().mockResolvedValue(Buffer.from('%PDF-1.7')),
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
});
