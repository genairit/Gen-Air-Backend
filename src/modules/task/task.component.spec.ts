import {
  ValidationPipe,
  INestApplication,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import request from 'supertest';
import { Server } from 'node:http';
import { Test } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import { TaskService } from './task.service';
import { AuthGuard } from '@Guards/auth.guard';
import { TaskController } from './task.controller';
import { TaskRepository } from './task.repository';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AuthService } from '@Modules/auth/auth.service';
import { UserService } from '@Modules/user/user.service';
import { USER_ROLES } from '@Constants/user-role.constant';
import { TASK_TYPES } from './constants/task-type.constant';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { IUser } from '@Modules/user/interfaces/user.interface';
import { TASK_STATUSES } from './constants/task-status.constant';
import { ProjectService } from '@Modules/project/project.service';
import { DOMAIN_EVENTS } from '@Constants/domain-events.constant';
import { encodeTaskCursor } from './utilities/task-cursor.utility';
import { CustomerService } from '@Modules/customer/customer.service';
import { QuotationService } from '@Modules/quotation/quotation.service';
import { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { baselinePermissions } from '../../testing/authorization.fixture';
import { ITask, TTaskUpdateAttributes } from './interfaces/task.interface';
import { TASK_SORTS, TASK_SORT_VALUES } from './constants/task-sort.constant';
import { ActivityLogService } from '@Modules/activity-log/activity-log.service';
import { TaskStatusTransitionRepository } from './task-status-transition.repository';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';

const TASK_ID = '00000000-0000-4000-8000-000000000001';
const PROJECT_ID = '00000000-0000-4000-8000-000000000002';
const CUSTOMER_ID = '00000000-0000-4000-8000-000000000003';
const EMPLOYEE_ID = '00000000-0000-4000-8000-000000000004';
const OTHER_ID = '00000000-0000-4000-8000-000000000005';
const MANAGER_ID = '00000000-0000-4000-8000-000000000006';
const makeUser = (
  id: string,
  role: IUser['role'],
  assignedRoles: IUser['role'][] = [role],
): IAuthorizedUser => ({
  permissions: baselinePermissions(role),
  id,
  role,
  assignedRoles,
  email: `${id}@test.invalid`,
  phone: '0500000000',
  firstName: 'Test',
  lastName: 'User',
  employeeNumber: id,
  createdAt: new Date(),
  updatedAt: new Date(),
  deletedAt: null,
});
const users = {
  manager: makeUser(MANAGER_ID, USER_ROLES.SYSTEM_ADMIN),
  employee: makeUser(EMPLOYEE_ID, USER_ROLES.ENGINEER),
  engineeringLead: makeUser(OTHER_ID, USER_ROLES.ENGINEERING_LEAD),
  other: makeUser(OTHER_ID, USER_ROLES.ENGINEER),
  secretary: makeUser(OTHER_ID, USER_ROLES.SECRETARY),
  finance: makeUser(OTHER_ID, USER_ROLES.FINANCE, [
    USER_ROLES.FINANCE,
    USER_ROLES.ENGINEER,
  ]),
  installer: makeUser(OTHER_ID, USER_ROLES.INSTALLER),
  projectManager: makeUser(OTHER_ID, USER_ROLES.PROJECT_MANAGER),
};
const task = (): ITask => ({
  taskType: TASK_TYPES.GENERAL,
  id: TASK_ID,
  projectId: PROJECT_ID,
  customerId: CUSTOMER_ID,
  createdById: MANAGER_ID,
  assigneeId: EMPLOYEE_ID,
  title: 'Task',
  description: null,
  waitingFor: null,
  followUpAt: null,
  dueDate: null,
  status: 'to_do',
  isUrgent: false,
  urgencyMarkedById: null,
  urgencyMarkedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  deletedAt: null,
});

describe('Task HTTP permission boundaries', () => {
  const state = { task: task() };
  const repository = {
    findById: jest.fn((): Promise<ITask | null> => Promise.resolve(state.task)),
    findDetailedById: jest
      .fn<Promise<ITask | null>, [string, object?]>()
      .mockImplementation(() => Promise.resolve(state.task)),
    findByFilter: jest.fn(() =>
      Promise.resolve({ items: [state.task], nextCursor: null }),
    ),
    findProtectedForProject: jest.fn(() => Promise.resolve([] as ITask[])),
    create: jest
      .fn<Promise<ITask>, [object, object?]>()
      .mockImplementation(() => Promise.resolve(state.task)),
    update: jest.fn((_id: string, changes: TTaskUpdateAttributes) => {
      state.task = { ...state.task, ...changes };
      return Promise.resolve();
    }),
    countByFilter: jest.fn(() =>
      Promise.resolve([{ status: 'to_do', isUrgent: false, count: 1 }]),
    ),
    softDelete: jest.fn(() => Promise.resolve()),
  };
  const transitions = {
    create: jest.fn<Promise<void>, [object, object?]>().mockResolvedValue(),
    findByTask: jest.fn(() => Promise.resolve([] as object[])),
  };
  const events = { emitAsync: jest.fn(() => Promise.resolve([])) };
  const projectService = {
    getById: jest.fn(() => Promise.resolve({ id: PROJECT_ID })),
    assertEditable: jest.fn(() => Promise.resolve()),
  };
  const customerService = {
    getById: jest.fn(() => Promise.resolve({ id: CUSTOMER_ID })),
  };
  const userService = {
    getById: jest.fn((): Promise<IUser> => Promise.resolve(users.employee)),
  };
  const application: { app: INestApplication<Server> | null } = { app: null };
  const server = () => application.app!.getHttpServer();
  const payload = {
    projectId: PROJECT_ID,
    title: 'New task',
    assigneeId: EMPLOYEE_ID,
    description: 'Required task description',
    dueDate: '2099-10-15',
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [TaskController],
      providers: [
        { provide: QuotationService, useValue: {} },
        {
          provide: ActivityLogService,
          useValue: { recordEvent: jest.fn().mockResolvedValue(undefined) },
        },
        TaskService,
        { provide: TaskRepository, useValue: repository },
        { provide: TaskStatusTransitionRepository, useValue: transitions },
        { provide: ProjectService, useValue: projectService },
        { provide: CustomerService, useValue: customerService },
        {
          provide: UserService,
          useValue: userService,
        },
        {
          provide: DatabaseTransactionService,
          useValue: {
            run: (work: () => Promise<unknown>) => work(),
            lockKey: () => Promise.resolve(),
          },
        },
        { provide: EventEmitter2, useValue: events },
        {
          provide: AuthService,
          useValue: {
            authenticate: (token: string) => {
              if (!(token in users)) throw new UnauthorizedException();
              return Promise.resolve(users[token as keyof typeof users]);
            },
          },
        },
        { provide: APP_GUARD, useClass: AuthGuard },
      ],
    }).compile();
    application.app = module.createNestApplication<INestApplication<Server>>();
    application.app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await application.app.init();
  });
  beforeEach(() => {
    jest.clearAllMocks();
    state.task = task();
    repository.findProtectedForProject.mockResolvedValue([]);
    for (const actor of Object.values(users)) {
      actor.permissions = baselinePermissions(actor.role);
    }
    userService.getById.mockReset();
    userService.getById.mockImplementation(() =>
      Promise.resolve(users.employee),
    );
  });
  afterAll(async () => {
    await application.app?.close();
  });

  it('authorizes a granted feature for an engineer without relying on the role name', async () => {
    users.employee.permissions = [
      PERMISSIONS.TASKS_CREATE,
      PERMISSIONS.TASKS_ASSIGN,
    ];

    await request(server())
      .post('/task')
      .auth('employee', { type: 'bearer' })
      .send(payload)
      .expect(201);
  });

  it('requires assignment permission independently when creating an assigned task', async () => {
    users.manager.permissions = [PERMISSIONS.TASKS_CREATE];
    await request(server())
      .post('/task')
      .auth('manager', { type: 'bearer' })
      .send(payload)
      .expect(403);
    expect(repository.create).not.toHaveBeenCalled();

    await request(server())
      .post('/task')
      .auth('manager', { type: 'bearer' })
      .send({ ...payload, assigneeId: null })
      .expect(201);
  });

  it('creates a task that already waits for an answer, with who and a follow-up date', async () => {
    users.manager.permissions = [PERMISSIONS.TASKS_CREATE];
    repository.create.mockClear();

    await request(server())
      .post('/task')
      .auth('manager', { type: 'bearer' })
      .send({
        ...payload,
        assigneeId: null,
        status: 'sent_for_approval',
        waitingFor: ' אדריכל ',
      })
      .expect(201);
    expect(repository.create.mock.calls[0][0]).toMatchObject({
      status: 'sent_for_approval',
      waitingFor: 'אדריכל',
      followUpAt: expect.any(Date) as Date,
    });

    await request(server())
      .post('/task')
      .auth('manager', { type: 'bearer' })
      .send({ ...payload, assigneeId: null, status: 'sent_for_approval' })
      .expect(400);
    await request(server())
      .post('/task')
      .auth('manager', { type: 'bearer' })
      .send({
        ...payload,
        assigneeId: null,
        status: 'completed',
        waitingFor: 'x',
      })
      .expect(400);
  });

  it('reads exact protected task slots, including a retained unavailable slot, with create permission', async () => {
    repository.findProtectedForProject.mockResolvedValueOnce([
      { ...task(), taskType: TASK_TYPES.QUOTATION, customerId: null },
      {
        ...task(),
        id: OTHER_ID,
        taskType: TASK_TYPES.PLANNING,
        customerId: null,
        deletedAt: new Date(),
      },
    ]);
    const response = await request(server())
      .get(`/task/project/${PROJECT_ID}/protected`)
      .auth('manager', { type: 'bearer' })
      .expect(200);
    expect(response.body).toEqual([
      { id: TASK_ID, taskType: TASK_TYPES.QUOTATION, available: true },
      { id: OTHER_ID, taskType: TASK_TYPES.PLANNING, available: false },
    ]);
    users.manager.permissions = [PERMISSIONS.TASKS_READ];
    await request(server())
      .get(`/task/project/${PROJECT_ID}/protected`)
      .auth('manager', { type: 'bearer' })
      .expect(403);
  });

  it('accepts a task engineer whose active role differs from the assigned role', async () => {
    users.employee.permissions = [
      PERMISSIONS.TASKS_CREATE,
      PERMISSIONS.TASKS_ASSIGN,
    ];
    userService.getById.mockResolvedValue(users.finance);

    await request(server())
      .post('/task')
      .auth('employee', { type: 'bearer' })
      .send({ ...payload, assigneeId: OTHER_ID })
      .expect(201);
  });

  it('does not allow an assignee field to bypass a content-only edit grant', async () => {
    users.manager.permissions = [PERMISSIONS.TASKS_UPDATE];
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ assigneeId: null })
      .expect(403);
    expect(repository.update).not.toHaveBeenCalled();

    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ title: 'Content-only change' })
      .expect(200);
  });

  it('requires urgency permission independently of content editing', async () => {
    users.manager.permissions = [PERMISSIONS.TASKS_UPDATE];
    await request(server())
      .patch(`/task/${TASK_ID}/urgency`)
      .auth('manager', { type: 'bearer' })
      .send({ isUrgent: true })
      .expect(403);
    expect(repository.update).not.toHaveBeenCalled();
    users.manager.permissions = [PERMISSIONS.TASKS_URGENCY_CHANGE];

    await request(server())
      .patch(`/task/${TASK_ID}/urgency`)
      .auth('manager', { type: 'bearer' })
      .send({ isUrgent: true })
      .expect(200);
  });

  it('does not let a claim grant bypass engineering assignee eligibility', async () => {
    state.task.assigneeId = null;
    users.secretary.permissions = [PERMISSIONS.TASKS_CLAIM];
    userService.getById.mockResolvedValueOnce(users.secretary);

    await request(server())
      .patch(`/task/${TASK_ID}/claim`)
      .auth('secretary', { type: 'bearer' })
      .expect(400);

    expect(repository.update).not.toHaveBeenCalled();
  });

  it('requires authentication', async () => {
    await request(server()).get('/task').expect(401);
  });
  it.each(['employee', 'secretary', 'projectManager', 'finance'])(
    'denies manager mutations to %s',
    async (token) => {
      await request(server())
        .post('/task')
        .auth(token, { type: 'bearer' })
        .send(payload)
        .expect(403);
      await request(server())
        .patch(`/task/${TASK_ID}`)
        .auth(token, { type: 'bearer' })
        .send({ assigneeId: OTHER_ID })
        .expect(403);
      await request(server())
        .patch(`/task/${TASK_ID}/urgency`)
        .auth(token, { type: 'bearer' })
        .send({ isUrgent: true })
        .expect(403);
      await request(server())
        .delete(`/task/${TASK_ID}`)
        .auth(token, { type: 'bearer' })
        .expect(403);
      expect(repository.update).not.toHaveBeenCalled();
    },
  );
  it.each(['secretary', 'installer', 'projectManager', 'finance'])(
    'denies status changes and claiming to %s',
    async (token) => {
      state.task.assigneeId = null;
      await request(server())
        .patch(`/task/${TASK_ID}/status`)
        .auth(token, { type: 'bearer' })
        .send({ status: 'in_progress' })
        .expect(403);
      await request(server())
        .patch(`/task/${TASK_ID}/claim`)
        .auth(token, { type: 'bearer' })
        .expect(403);
      expect(repository.update).not.toHaveBeenCalled();
    },
  );
  it('rejects assigning a task to a non-engineering employee', async () => {
    userService.getById.mockResolvedValueOnce(users.installer);
    await request(server())
      .post('/task')
      .auth('manager', { type: 'bearer' })
      .send(payload)
      .expect(400);
    userService.getById.mockResolvedValueOnce(users.secretary);
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ assigneeId: OTHER_ID })
      .expect(400);
    expect(repository.create).not.toHaveBeenCalled();
    expect(repository.update).not.toHaveBeenCalled();
  });
  it('allows assigning a task to an engineering lead', async () => {
    userService.getById.mockResolvedValueOnce(users.engineeringLead);

    await request(server())
      .post('/task')
      .auth('manager', { type: 'bearer' })
      .send({ ...payload, assigneeId: OTHER_ID })
      .expect(201);
  });
  it('denies management claiming a task', async () => {
    state.task.assigneeId = null;
    await request(server())
      .patch(`/task/${TASK_ID}/claim`)
      .auth('manager', { type: 'bearer' })
      .expect(403);
    expect(state.task.assigneeId).toBeNull();
  });
  it('lets an admin edit a task that keeps its legacy non-engineer assignee', async () => {
    state.task = { ...task(), assigneeId: OTHER_ID };
    userService.getById.mockResolvedValue(users.installer);
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ title: 'Renamed' })
      .expect(200);
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ title: 'Renamed again', assigneeId: OTHER_ID })
      .expect(200);
    expect(userService.getById).not.toHaveBeenCalled();
    expect(state.task.title).toBe('Renamed again');
  });
  it('allows engineers and admins to change status', async () => {
    await request(server())
      .patch(`/task/${TASK_ID}/status`)
      .auth('employee', { type: 'bearer' })
      .send({ status: 'in_progress' })
      .expect(200);
    expect(state.task.status).toBe('in_progress');
    await request(server())
      .patch(`/task/${TASK_ID}/status`)
      .auth('other', { type: 'bearer' })
      .send({ status: 'sent_for_approval' })
      .expect(200);
    await request(server())
      .patch(`/task/${TASK_ID}/status`)
      .auth('manager', { type: 'bearer' })
      .send({ status: 'sent_for_approval' })
      .expect(200);
  });
  it('schedules waiting tasks once and rejects stale or closed follow-ups', async () => {
    const setStatus = (status: string) =>
      request(server())
        .patch(`/task/${TASK_ID}/status`)
        .auth('employee', { type: 'bearer' })
        .send({ status });
    const followUp = (expectedUpdatedAt: string) =>
      request(server())
        .patch(`/task/${TASK_ID}/follow-up`)
        .auth('employee', { type: 'bearer' })
        .send({
          expectedUpdatedAt,
          waitingFor: ' Architect ',
          followUpAt: '2099-01-01T12:00:00Z',
        });
    await setStatus('waiting_for_response').expect(200);
    const initial = state.task.followUpAt;
    expect(initial?.getTime()).toBeGreaterThan(
      Date.now() + 70 * 60 * 60 * 1000,
    );
    await setStatus('waiting_for_response').expect(200);
    expect(state.task.followUpAt).toEqual(initial);
    await followUp('2000-01-01T00:00:00Z').expect(409);
    await followUp(state.task.updatedAt.toISOString()).expect(200);
    expect(state.task.waitingFor).toBe('Architect');
    await setStatus('in_progress').expect(200);
    expect(state.task.followUpAt).toBeNull();
    expect(state.task.waitingFor).toBeNull();
    await followUp(state.task.updatedAt.toISOString()).expect(409);
  });
  it('also schedules and accepts a follow-up for tasks sent for approval', async () => {
    const send = (path: string, body: object) =>
      request(server())
        .patch(`/task/${TASK_ID}/${path}`)
        .auth('employee', { type: 'bearer' })
        .send(body);
    await send('status', { status: 'sent_for_approval' }).expect(200);
    expect(state.task.followUpAt?.getTime()).toBeGreaterThan(
      Date.now() + 70 * 60 * 60 * 1000,
    );
    await send('follow-up', {
      waitingFor: 'לקוח',
      followUpAt: '2099-01-01T12:00:00Z',
      expectedUpdatedAt: state.task.updatedAt.toISOString(),
    }).expect(200);
    expect(state.task.waitingFor).toBe('לקוח');
    await send('status', { status: 'to_do' }).expect(200);
    expect(state.task.waitingFor).toBeNull();
  });
  it('records who changed the status, from and to, and nothing for a repeat', async () => {
    state.task = { ...state.task, status: 'to_do' };
    transitions.create.mockClear();
    const changeTo = (status: string) =>
      request(server())
        .patch(`/task/${TASK_ID}/status`)
        .auth('employee', { type: 'bearer' })
        .send({ status })
        .expect(200);

    await changeTo('in_progress');
    await changeTo('in_progress');

    expect(transitions.create).toHaveBeenCalledTimes(1);
    expect(transitions.create.mock.calls[0][0]).toEqual({
      taskId: TASK_ID,
      toStatus: 'in_progress',
      changedById: EMPLOYEE_ID,
      changedByRole: USER_ROLES.ENGINEER,
      fromStatus: 'to_do',
    });
  });

  it('records the initial status when a task is created', async () => {
    transitions.create.mockClear();

    await request(server())
      .post('/task')
      .auth('manager', { type: 'bearer' })
      .send(payload)
      .expect(201);

    expect(transitions.create.mock.calls[0][0]).toMatchObject({
      taskId: TASK_ID,
      fromStatus: null,
      changedById: MANAGER_ID,
    });
  });

  it('returns the status history from the repository and 404s for a missing task', async () => {
    const history = [{ id: 'newest' }, { id: 'oldest' }];
    transitions.findByTask.mockResolvedValueOnce(history);

    const response = await request(server())
      .get(`/task/${TASK_ID}/transitions`)
      .auth('employee', { type: 'bearer' })
      .expect(200);

    expect(response.body).toEqual(history);
    expect(transitions.findByTask).toHaveBeenCalledWith(TASK_ID);

    repository.findById.mockResolvedValueOnce(null);
    await request(server())
      .get(`/task/${TASK_ID}/transitions`)
      .auth('employee', { type: 'bearer' })
      .expect(404);
  });

  it('blocks status/urgency mass assignment and invalid status', async () => {
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ status: 'in_progress', isUrgent: true })
      .expect(400);
    await request(server())
      .patch(`/task/${TASK_ID}/status`)
      .auth('employee', { type: 'bearer' })
      .send({ status: 'in_progress', isUrgent: true })
      .expect(400);
    await request(server())
      .patch(`/task/${TASK_ID}/status`)
      .auth('employee', { type: 'bearer' })
      .send({ status: 'unknown' })
      .expect(400);
  });
  it('shares the task list while keeping my tasks scoped to the caller', async () => {
    await request(server())
      .get(`/task?assigneeId=${OTHER_ID}&isUrgent=false`)
      .auth('employee', { type: 'bearer' })
      .expect(200);
    expect(repository.findByFilter).toHaveBeenLastCalledWith(
      expect.objectContaining({ assigneeId: OTHER_ID, isUrgent: false }),
      expect.anything(),
    );
    await request(server())
      .get(`/task/my-tasks?assigneeId=${OTHER_ID}`)
      .auth('manager', { type: 'bearer' })
      .expect(200);
    expect(repository.findByFilter).toHaveBeenLastCalledWith(
      expect.objectContaining({ assigneeId: MANAGER_ID }),
      expect.anything(),
    );
    await request(server())
      .get(`/task/${TASK_ID}`)
      .auth('other', { type: 'bearer' })
      .expect(200);
  });
  it.each(TASK_SORT_VALUES)(
    'retains personal scope and filters for %s sorting',
    async (sort) => {
      await request(server())
        .get('/task/my-tasks')
        .query({
          sort,
          assigneeId: OTHER_ID,
          status: TASK_STATUSES.IN_PROGRESS,
          isUrgent: false,
          search: 'test',
        })
        .auth('employee', { type: 'bearer' })
        .expect(200);
      expect(repository.findByFilter).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sort,
          assigneeId: EMPLOYEE_ID,
          status: TASK_STATUSES.IN_PROGRESS,
          isUrgent: false,
          search: 'test',
        }),
        expect.anything(),
      );
    },
  );

  it.each(['unknown', '', [TASK_SORTS.DEFAULT, TASK_SORTS.DUE_DATE_ASC]])(
    'rejects unsupported sort query %j before querying',
    async (sort) => {
      await request(server())
        .get('/task/my-tasks')
        .query({ sort })
        .auth('employee', { type: 'bearer' })
        .expect(400);
      expect(repository.findByFilter).not.toHaveBeenCalled();
    },
  );

  it('rejects a cursor for another requested sort at the HTTP boundary', async () => {
    const batchCursor = encodeTaskCursor(
      { id: TASK_ID, isUrgent: false, dueDate: null },
      TASK_SORTS.DUE_DATE_ASC,
    );
    await request(server())
      .get('/task/my-tasks')
      .query({ sort: TASK_SORTS.DUE_DATE_DESC, batchCursor })
      .auth('employee', { type: 'bearer' })
      .expect(400);
    expect(repository.findByFilter).not.toHaveBeenCalled();
  });

  it('accepts the tagged sort cursor and preserves its batch metadata', async () => {
    const batchCursor = encodeTaskCursor(
      { id: TASK_ID, isUrgent: false, dueDate: null },
      TASK_SORTS.DUE_DATE_DESC,
    );
    await request(server())
      .get('/task/my-tasks')
      .query({ sort: TASK_SORTS.DUE_DATE_DESC, batchCursor, batchSize: 2 })
      .auth('employee', { type: 'bearer' })
      .expect(200);
    expect(repository.findByFilter).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sort: TASK_SORTS.DUE_DATE_DESC,
        assigneeId: EMPLOYEE_ID,
      }),
      expect.objectContaining({ batchCursor, batchSize: 2 }),
    );
  });

  it('keeps legacy untagged cursors for default order only', async () => {
    const batchCursor = Buffer.from(
      JSON.stringify({ id: TASK_ID, isUrgent: false, dueDate: null }),
    ).toString('base64url');
    await request(server())
      .get('/task/my-tasks')
      .query({ batchCursor })
      .auth('employee', { type: 'bearer' })
      .expect(200);
    await request(server())
      .get('/task/my-tasks')
      .query({ batchCursor, sort: TASK_SORTS.DUE_DATE_ASC })
      .auth('employee', { type: 'bearer' })
      .expect(400);
  });

  it('keeps existing authentication and feature permission boundaries for sorted lists', async () => {
    await request(server())
      .get('/task/my-tasks')
      .query({ sort: TASK_SORTS.DUE_DATE_ASC })
      .expect(401);
    users.employee.permissions = [];
    await request(server())
      .get('/task/my-tasks')
      .query({ sort: TASK_SORTS.DUE_DATE_ASC })
      .auth('employee', { type: 'bearer' })
      .expect(403);
    expect(repository.findByFilter).not.toHaveBeenCalled();
  });

  it('emits only on false-to-true urgency transitions', async () => {
    await request(server())
      .patch(`/task/${TASK_ID}/urgency`)
      .auth('manager', { type: 'bearer' })
      .send({ isUrgent: true })
      .expect(200);
    expect(events.emitAsync).toHaveBeenCalledWith(
      DOMAIN_EVENTS.TASK_BECAME_URGENT,
      expect.objectContaining({ taskId: TASK_ID, changedById: MANAGER_ID }),
    );
    await request(server())
      .patch(`/task/${TASK_ID}/urgency`)
      .auth('manager', { type: 'bearer' })
      .send({ isUrgent: true })
      .expect(200);
    expect(events.emitAsync).toHaveBeenCalledTimes(1);
    await request(server())
      .patch(`/task/${TASK_ID}/urgency`)
      .auth('manager', { type: 'bearer' })
      .send({ isUrgent: false })
      .expect(200);
    expect(events.emitAsync).toHaveBeenCalledTimes(1);
  });
  it('permits manager CRUD and rejects null required fields', async () => {
    await request(server())
      .post('/task')
      .auth('manager', { type: 'bearer' })
      .send(payload)
      .expect(201);
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ title: null })
      .expect(400);
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ title: ' Updated ', assigneeId: null })
      .expect(200);
    expect(state.task.title).toBe('Updated');
    expect(state.task.assigneeId).toBeNull();
    await request(server())
      .delete(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .expect(204);
  });
  it('keeps description valid and rejects past or malformed optional edit dates', async () => {
    const reject = (changes: object) =>
      request(server())
        .patch(`/task/${TASK_ID}`)
        .auth('manager', { type: 'bearer' })
        .send(changes)
        .expect(400);

    await reject({ description: null });
    await reject({ description: '   ' });
    await reject({ dueDate: '2000-01-01' });
    await reject({ dueDate: '' });
    await reject({ dueDate: 'not-a-date' });
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('clears an optional due date explicitly while preserving it on unrelated edits', async () => {
    const originalDueDate = new Date('2099-10-15');
    state.task.dueDate = originalDueDate;
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ title: 'No date change' })
      .expect(200);
    expect(state.task.dueDate).toEqual(originalDueDate);
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ dueDate: null })
      .expect(200);
    expect(state.task.dueDate).toBeNull();
    expect(repository.update.mock.calls.at(-1)?.[1]).toEqual({ dueDate: null });
  });

  it('passes the search through to the task list but not to the counts', async () => {
    await request(server())
      .get('/task?search=מדידה')
      .auth('employee', { type: 'bearer' })
      .expect(200);
    expect(repository.findByFilter).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: 'מדידה' }),
      expect.anything(),
    );
    await request(server())
      .get('/task/counts?search=מדידה')
      .auth('employee', { type: 'bearer' })
      .expect(200);
    expect(repository.countByFilter).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: null }),
    );
  });

  it('returns the task with its related records', async () => {
    await request(server())
      .get(`/task/${TASK_ID}`)
      .auth('employee', { type: 'bearer' })
      .expect(200);
    expect(repository.findDetailedById.mock.calls.at(-1)?.[0]).toBe(TASK_ID);
  });

  it('rejects malformed UUIDs, booleans, and blank titles', async () => {
    await request(server())
      .get('/task/invalid')
      .auth('manager', { type: 'bearer' })
      .expect(400);
    await request(server())
      .get('/task?isUrgent=invalid')
      .auth('manager', { type: 'bearer' })
      .expect(400);
    await request(server())
      .post('/task')
      .auth('manager', { type: 'bearer' })
      .send({ ...payload, title: '  ' })
      .expect(400);
  });
  it('returns 404 for a missing task', async () => {
    repository.findDetailedById.mockResolvedValueOnce(null);
    await request(server())
      .get(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .expect(404);
  });
  it('creates a project task without storing a customer link', async () => {
    await request(server())
      .post('/task')
      .auth('manager', { type: 'bearer' })
      .send(payload)
      .expect(201);
    expect(projectService.getById).toHaveBeenCalledWith(PROJECT_ID);
    expect(customerService.getById).not.toHaveBeenCalled();
    expect(repository.create.mock.calls.at(-1)?.[0]).toMatchObject({
      projectId: PROJECT_ID,
      customerId: null,
    });
  });
  it('rejects a customer-only task before looking up either relation', async () => {
    await request(server())
      .post('/task')
      .auth('manager', { type: 'bearer' })
      .send({ ...payload, projectId: null, customerId: CUSTOMER_ID })
      .expect(400);
    expect(customerService.getById).not.toHaveBeenCalled();
    expect(projectService.getById).not.toHaveBeenCalled();
    expect(repository.create).not.toHaveBeenCalled();
  });
  it.each([
    ['both links', { customerId: CUSTOMER_ID }],
    ['no link', { projectId: null }],
    ['a malformed link', { projectId: 'not-a-uuid' }],
  ])('rejects a task with %s', async (_case, change) => {
    await request(server())
      .post('/task')
      .auth('manager', { type: 'bearer' })
      .send({ ...payload, ...change })
      .expect(400);
    expect(repository.create).not.toHaveBeenCalled();
  });
  it('rejects a link to a missing project', async () => {
    projectService.getById.mockRejectedValueOnce(new NotFoundException());
    await request(server())
      .post('/task')
      .auth('manager', { type: 'bearer' })
      .send(payload)
      .expect(404);
    expect(repository.create).not.toHaveBeenCalled();
  });
  it('relinks a general task only to another existing project', async () => {
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ projectId: OTHER_ID })
      .expect(200);
    expect(state.task).toMatchObject({ projectId: OTHER_ID, customerId: null });
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ customerId: CUSTOMER_ID, projectId: null })
      .expect(400);
    expect(state.task).toMatchObject({ projectId: OTHER_ID, customerId: null });
  });
  it('rejects both links on edit', async () => {
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ projectId: PROJECT_ID, customerId: CUSTOMER_ID })
      .expect(400);
    expect(repository.update).not.toHaveBeenCalled();
  });
  it('keeps the link when an edit omits it', async () => {
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ title: 'Renamed' })
      .expect(200);
    expect(repository.update.mock.calls.at(-1)?.[1]).toEqual({
      title: 'Renamed',
    });
  });
  it('returns 404 when editing to a missing project', async () => {
    projectService.getById.mockRejectedValueOnce(new NotFoundException());
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ projectId: OTHER_ID })
      .expect(404);
    expect(repository.update).not.toHaveBeenCalled();
  });
  it('keeps a historical customer-only task readable and editable without reassignment', async () => {
    state.task.projectId = null;
    await request(server())
      .get(`/task/${TASK_ID}`)
      .auth('employee', { type: 'bearer' })
      .expect(200);
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ title: 'Historical customer-only task', dueDate: null })
      .expect(200);
    await request(server())
      .patch(`/task/${TASK_ID}/status`)
      .auth('employee', { type: 'bearer' })
      .send({ status: 'in_progress' })
      .expect(200);
    expect(state.task).toMatchObject({
      id: TASK_ID,
      projectId: null,
      customerId: CUSTOMER_ID,
      taskType: TASK_TYPES.GENERAL,
    });
  });
  it('keeps both links of a legacy task when editing other fields', async () => {
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ title: 'Legacy' })
      .expect(200);
    expect(state.task).toMatchObject({
      projectId: PROJECT_ID,
      customerId: CUSTOMER_ID,
    });
  });
  it('reports the project customer on urgency events for project tasks', async () => {
    state.task = {
      ...task(),
      customerId: null,
      project: {
        id: PROJECT_ID,
        code: 'P-1',
        name: 'Project',
        customer: { id: OTHER_ID, name: 'Owner' },
      },
    };
    await request(server())
      .patch(`/task/${TASK_ID}/urgency`)
      .auth('manager', { type: 'bearer' })
      .send({ isUrgent: true })
      .expect(200);
    expect(events.emitAsync).toHaveBeenCalledWith(
      DOMAIN_EVENTS.TASK_BECAME_URGENT,
      expect.objectContaining({ projectId: PROJECT_ID, customerId: OTHER_ID }),
    );
  });
  it('does not emit urgency events when the database transaction fails', async () => {
    const transactions = application.app!.get(DatabaseTransactionService);
    const failure = jest
      .spyOn(transactions, 'run')
      .mockRejectedValueOnce(new Error('transaction failed'));
    await request(server())
      .patch(`/task/${TASK_ID}/urgency`)
      .auth('manager', { type: 'bearer' })
      .send({ isUrgent: true })
      .expect(500);
    expect(events.emitAsync).not.toHaveBeenCalled();
    failure.mockRestore();
  });
  it('requires nonblank description and validates a date only when one is supplied', async () => {
    for (const change of [
      { description: null },
      { description: '  ' },
      { dueDate: '' },
      { dueDate: 'not-a-date' },
      { dueDate: '2000-01-01' },
    ]) {
      await request(server())
        .post('/task')
        .auth('manager', { type: 'bearer' })
        .send({ ...payload, ...change })
        .expect(400);
    }
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('creates unassigned general tasks with no invented due date', async () => {
    const withoutDate = Object.fromEntries(
      Object.entries(payload).filter(([key]) => key !== 'dueDate'),
    );
    for (const input of [
      withoutDate,
      { ...withoutDate, dueDate: null, taskType: TASK_TYPES.GENERAL },
    ]) {
      await request(server())
        .post('/task')
        .auth('manager', { type: 'bearer' })
        .send({ ...input, assigneeId: null, customerId: null })
        .expect(201);
      expect(repository.create.mock.calls.at(-1)?.[0]).toMatchObject({
        taskType: TASK_TYPES.GENERAL,
        projectId: PROJECT_ID,
        customerId: null,
        assigneeId: null,
        dueDate: null,
      });
    }
  });

  it.each([TASK_TYPES.QUOTATION, TASK_TYPES.PLANNING])(
    'allows deliberate creation of %s for a project',
    async (taskType) => {
      await request(server())
        .post('/task')
        .auth('manager', { type: 'bearer' })
        .send({ ...payload, taskType })
        .expect(201);
      expect(repository.create.mock.calls.at(-1)?.[0]).toMatchObject({
        taskType,
        projectId: PROJECT_ID,
        customerId: null,
      });
      expect(transitions.create).toHaveBeenCalledTimes(1);
    },
  );

  it('rejects an unknown task type at the API boundary', async () => {
    await request(server())
      .post('/task')
      .auth('manager', { type: 'bearer' })
      .send({ ...payload, taskType: 'unknown' })
      .expect(400);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it.each([TASK_TYPES.QUOTATION, TASK_TYPES.PLANNING])(
    'rejects a second %s task for the same project',
    async (taskType) => {
      repository.findProtectedForProject.mockResolvedValueOnce([
        { ...task(), taskType, customerId: null },
      ]);
      await request(server())
        .post('/task')
        .auth('manager', { type: 'bearer' })
        .send({ ...payload, taskType })
        .expect(409);
      expect(repository.create).not.toHaveBeenCalled();
    },
  );

  it.each([TASK_TYPES.QUOTATION, TASK_TYPES.PLANNING])(
    'protects the lifetime slot of a %s task',
    async (taskType) => {
      state.task = {
        ...task(),
        taskType,
        customerId: null,
        status: 'completed',
      };
      await request(server())
        .delete(`/task/${TASK_ID}`)
        .auth('manager', { type: 'bearer' })
        .expect(409);
      await request(server())
        .patch(`/task/${TASK_ID}`)
        .auth('manager', { type: 'bearer' })
        .send({ taskType: TASK_TYPES.GENERAL })
        .expect(400);
      await request(server())
        .patch(`/task/${TASK_ID}`)
        .auth('manager', { type: 'bearer' })
        .send({ projectId: OTHER_ID })
        .expect(409);
      expect(repository.softDelete).not.toHaveBeenCalled();
      expect(repository.update).not.toHaveBeenCalled();
      expect(state.task).toMatchObject({
        id: TASK_ID,
        projectId: PROJECT_ID,
        taskType,
        status: 'completed',
      });
    },
  );

  it.each([TASK_TYPES.QUOTATION, TASK_TYPES.PLANNING])(
    'reopens the same %s task and appends its history',
    async (taskType) => {
      state.task = {
        ...task(),
        taskType,
        customerId: null,
        status: 'sent_for_approval',
      };
      await request(server())
        .patch(`/task/${TASK_ID}/status`)
        .auth('employee', { type: 'bearer' })
        .send({ status: 'completed' })
        .expect(200);
      await request(server())
        .patch(`/task/${TASK_ID}/status`)
        .auth('employee', { type: 'bearer' })
        .send({ status: 'in_progress' })
        .expect(200);
      expect(state.task).toMatchObject({
        id: TASK_ID,
        projectId: PROJECT_ID,
        taskType,
        status: 'in_progress',
      });
      expect(transitions.create.mock.calls.map(([entry]) => entry)).toEqual([
        {
          taskId: TASK_ID,
          fromStatus: 'sent_for_approval',
          toStatus: 'completed',
          changedById: EMPLOYEE_ID,
          changedByRole: USER_ROLES.ENGINEER,
        },
        {
          taskId: TASK_ID,
          fromStatus: 'completed',
          toStatus: 'in_progress',
          changedById: EMPLOYEE_ID,
          changedByRole: USER_ROLES.ENGINEER,
        },
      ]);
      expect(repository.create).not.toHaveBeenCalled();
      expect(repository.softDelete).not.toHaveBeenCalled();
    },
  );

  it('blocks promotion of a general task to a protected type', async () => {
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({ taskType: TASK_TYPES.QUOTATION })
      .expect(400);
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('permits no-op protected type/project fields while editing allowed metadata', async () => {
    state.task = { ...task(), taskType: TASK_TYPES.PLANNING, customerId: null };
    await request(server())
      .patch(`/task/${TASK_ID}`)
      .auth('manager', { type: 'bearer' })
      .send({
        taskType: TASK_TYPES.PLANNING,
        projectId: PROJECT_ID,
        title: 'Updated planning instructions',
        dueDate: null,
      })
      .expect(200);
    expect(state.task).toMatchObject({
      taskType: TASK_TYPES.PLANNING,
      projectId: PROJECT_ID,
      title: 'Updated planning instructions',
      dueDate: null,
    });
  });

  it('claims only unassigned tasks as the authenticated caller', async () => {
    state.task.assigneeId = null;
    await request(server())
      .patch(`/task/${TASK_ID}/claim`)
      .auth('employee', { type: 'bearer' })
      .send({ assigneeId: OTHER_ID })
      .expect(200);
    expect(state.task.assigneeId).toBe(EMPLOYEE_ID);
    await request(server())
      .patch(`/task/${TASK_ID}/claim`)
      .auth('other', { type: 'bearer' })
      .expect(409);
    expect(state.task.assigneeId).toBe(EMPLOYEE_ID);
  });
  it('records, preserves, and clears the current urgency audit', async () => {
    await request(server())
      .patch(`/task/${TASK_ID}/urgency`)
      .auth('manager', { type: 'bearer' })
      .send({ isUrgent: true })
      .expect(200);
    const markedAt = state.task.urgencyMarkedAt;
    expect(state.task.urgencyMarkedById).toBe(MANAGER_ID);
    expect(markedAt).toBeInstanceOf(Date);
    await request(server())
      .patch(`/task/${TASK_ID}/urgency`)
      .auth('manager', { type: 'bearer' })
      .send({ isUrgent: true })
      .expect(200);
    expect(state.task.urgencyMarkedAt).toBe(markedAt);
    await request(server())
      .patch(`/task/${TASK_ID}/urgency`)
      .auth('manager', { type: 'bearer' })
      .send({ isUrgent: false })
      .expect(200);
    expect(state.task.urgencyMarkedAt).toBeNull();
    expect(state.task.urgencyMarkedById).toBeNull();
  });
  it('returns tab counts without the selected status/urgency and scopes my counts', async () => {
    await request(server())
      .get(
        '/task/counts?status=sent_for_approval&isUrgent=true&unassigned=true',
      )
      .auth('employee', { type: 'bearer' })
      .expect(200);
    expect(repository.countByFilter).toHaveBeenLastCalledWith(
      expect.objectContaining({
        status: null,
        isUrgent: null,
        unassigned: true,
      }),
    );
    await request(server())
      .get(`/task/my-tasks/counts?assigneeId=${OTHER_ID}`)
      .auth('employee', { type: 'bearer' })
      .expect(200);
    expect(repository.countByFilter).toHaveBeenLastCalledWith(
      expect.objectContaining({ assigneeId: EMPLOYEE_ID }),
    );
  });
});
