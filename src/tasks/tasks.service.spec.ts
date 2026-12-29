import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  ForbiddenAppException,
  InvalidStatusTransitionException,
  NotFoundAppException,
  ProjectArchivedException,
} from '../common/errors/app.exception.js';
import { UserRole } from '../users/user-role.enum.js';
import { TasksService } from './tasks.service.js';
import { TasksRepository } from './Repositories/tasks.repository.js';
import { ProjectsService } from '../projects/projects.service.js';
import { UsersRepository } from '../users/repositories/users.repository.js';
import { RequestContextService } from '../common/observability/request-context.js';
import {
  asPinoLogger,
  createFakePinoLogger,
} from '../../test/support/fake-pino-logger.js';
import { UnitOfWork } from '../database/unit-of-work.js';
import type { Task, TaskPatch } from './tasks.types.js';
import type { Project } from '../projects/projects.types.js';
import { DomainEvents } from '../events/domain-events.constants.js';
import type { EventEmitter2 } from '@nestjs/event-emitter';

describe('TasksService', () => {
  const orgId = '11111111-1111-4111-8111-111111111111';
  const creatorId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const adminActor = { id: creatorId, role: UserRole.ADMIN };
  const projectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const taskId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const project: Project = {
    id: projectId,
    key: 'TF',
    name: 'TaskFlow',
    description: null,
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    organizationId: orgId,
    nextTaskNumber: 1,
  };
  const task: Task = {
    id: taskId,
    projectId,
    number: 1,
    title: 'Build authentication',
    description: null,
    status: 'TODO',
    priority: 'HIGH',
    assigneeId: null,
    createdById: creatorId,
    dueDate: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    organizationId: orgId,
  };
  let service: TasksService;
  let repo: {
    create: ReturnType<typeof vi.fn>;
    bulkCreate: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    findByProject: ReturnType<typeof vi.fn>;
    findFeed: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    deleteByProject: ReturnType<typeof vi.fn>;
  };
  let projects: {
    getProjectForTask: ReturnType<typeof vi.fn>;
  };
  let transactionProjects: {
    findByIdForUpdate: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  let unitOfWork: {
    run: ReturnType<typeof vi.fn>;
  };
  let eventEmitter: { emit: ReturnType<typeof vi.fn> };
  let fakeLogger: ReturnType<typeof createFakePinoLogger>;

  beforeEach(() => {
    repo = {
      create: vi.fn(),
      bulkCreate: vi.fn(),
      findById: vi.fn(),
      findByProject: vi.fn(),
      findFeed: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      deleteByProject: vi.fn(),
    };
    projects = { getProjectForTask: vi.fn() };
    transactionProjects = {
      findByIdForUpdate: vi.fn(),
      update: vi.fn(),
    };
    const users = { findById: vi.fn().mockResolvedValue({ id: 'user-1' }) };
    unitOfWork = {
      run: vi.fn((work: (repositories: unknown) => Promise<unknown>) =>
        work({ projects: transactionProjects, tasks: repo, users }),
      ),
    };
    eventEmitter = { emit: vi.fn().mockReturnValue(true) };
    fakeLogger = createFakePinoLogger();
    service = new TasksService(
      repo as unknown as TasksRepository,
      projects as unknown as ProjectsService,
      unitOfWork as unknown as UnitOfWork,
      users as unknown as UsersRepository,
      new RequestContextService(),
      eventEmitter as unknown as EventEmitter2,
      asPinoLogger(fakeLogger),
    );
  });

  it('creates a task inside a transaction, increments the project counter, and returns a public key', async () => {
    transactionProjects.findByIdForUpdate.mockResolvedValue(project);
    repo.create.mockResolvedValue({ ...task, title: 'Build authentication' });
    transactionProjects.update.mockResolvedValue({
      ...project,
      nextTaskNumber: 2,
    });
    const result = await service.createTask(
      orgId,
      projectId,
      {
        title: 'Build authentication',
        priority: 'HIGH',
      },
      creatorId,
    );
    expect(transactionProjects.findByIdForUpdate).toHaveBeenCalledWith(
      orgId,
      projectId,
    );
    expect(repo.create).toHaveBeenCalledWith(orgId, projectId, 1, {
      title: 'Build authentication',
      description: undefined,
      priority: 'HIGH',
      assigneeId: undefined,
      createdById: creatorId,
      dueDate: undefined,
    });
    expect(transactionProjects.update).toHaveBeenCalledWith(orgId, projectId, {
      nextTaskNumber: 2,
    });
    expect(projects.getProjectForTask).not.toHaveBeenCalled();
    expect(result.key).toBe('TF-1');
    expect(result).not.toHaveProperty('organizationId');
  });

  it('bulk creates tasks under one project lock and advances the counter once', async () => {
    transactionProjects.findByIdForUpdate.mockResolvedValue(project);
    repo.bulkCreate.mockResolvedValue([
      task,
      {
        ...task,
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        number: 2,
        title: 'Second',
      },
    ]);
    transactionProjects.update.mockResolvedValue({
      ...project,
      nextTaskNumber: 3,
    });

    const result = await service.bulkCreateTasks(
      orgId,
      projectId,
      [{ title: 'First', priority: 'HIGH' }, { title: 'Second' }],
      creatorId,
    );

    expect(transactionProjects.findByIdForUpdate).toHaveBeenCalledTimes(1);
    expect(repo.bulkCreate).toHaveBeenCalledWith(orgId, projectId, 1, [
      {
        title: 'First',
        description: undefined,
        priority: 'HIGH',
        assigneeId: undefined,
        createdById: creatorId,
        dueDate: undefined,
      },
      {
        title: 'Second',
        description: undefined,
        priority: undefined,
        assigneeId: undefined,
        createdById: creatorId,
        dueDate: undefined,
      },
    ]);
    expect(transactionProjects.update).toHaveBeenCalledTimes(1);
    expect(transactionProjects.update).toHaveBeenCalledWith(orgId, projectId, {
      nextTaskNumber: 3,
    });
    expect(result.map((item) => item.key)).toEqual(['TF-1', 'TF-2']);
  });

  it('does not insert or advance the counter for a missing project', async () => {
    transactionProjects.findByIdForUpdate.mockResolvedValue(null);
    await expect(
      service.bulkCreateTasks(
        orgId,
        projectId,
        [{ title: 'First' }],
        creatorId,
      ),
    ).rejects.toBeInstanceOf(NotFoundAppException);
    expect(repo.bulkCreate).not.toHaveBeenCalled();
    expect(transactionProjects.update).not.toHaveBeenCalled();
  });

  it('does not insert into an archived project', async () => {
    transactionProjects.findByIdForUpdate.mockResolvedValue({
      ...project,
      status: 'ARCHIVED',
    });
    await expect(
      service.bulkCreateTasks(
        orgId,
        projectId,
        [{ title: 'First' }],
        creatorId,
      ),
    ).rejects.toBeInstanceOf(ProjectArchivedException);
    expect(repo.bulkCreate).not.toHaveBeenCalled();
    expect(transactionProjects.update).not.toHaveBeenCalled();
  });

  it('rejects creation when the project does not exist', async () => {
    transactionProjects.findByIdForUpdate.mockResolvedValue(null);
    await expect(
      service.createTask(orgId, projectId, { title: 'A task' }, creatorId),
    ).rejects.toBeInstanceOf(NotFoundAppException);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('rejects creation in an archived project', async () => {
    transactionProjects.findByIdForUpdate.mockResolvedValue({
      ...project,
      status: 'ARCHIVED',
    });
    await expect(
      service.createTask(orgId, projectId, { title: 'A task' }, creatorId),
    ).rejects.toBeInstanceOf(ProjectArchivedException);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('propagates a counter update failure without manual compensation', async () => {
    transactionProjects.findByIdForUpdate.mockResolvedValue(project);
    repo.create.mockResolvedValue(task);
    transactionProjects.update.mockRejectedValue(new Error('counter failed'));
    await expect(
      service.createTask(orgId, projectId, { title: 'A task' }, creatorId),
    ).rejects.toThrow('counter failed');
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('throws when the project counter update returns null', async () => {
    transactionProjects.findByIdForUpdate.mockResolvedValue(project);
    repo.create.mockResolvedValue(task);
    transactionProjects.update.mockResolvedValue(null);
    await expect(
      service.createTask(orgId, projectId, { title: 'A task' }, creatorId),
    ).rejects.toBeInstanceOf(NotFoundAppException);
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('returns the first feed page with a next cursor when more rows exist', async () => {
    repo.findFeed.mockResolvedValue([
      {
        item: {
          id: 'task-2',
          key: 'PRJ-2',
          title: 'Second',
          status: 'TODO',
          priority: 'MEDIUM',
          dueDate: null,
          createdAt: '2026-12-01T12:00:00.000Z',
          project: { id: 'project-1', key: 'PRJ', name: 'Project' },
          assignee: null,
        },
        cursor: { createdAt: '2026-12-01T12:00:00.000Z', id: 'task-2' },
      },
      {
        item: {
          id: 'task-1',
          key: 'PRJ-1',
          title: 'First',
          status: 'TODO',
          priority: 'MEDIUM',
          dueDate: null,
          createdAt: '2026-12-01T11:00:00.000Z',
          project: { id: 'project-1', key: 'PRJ', name: 'Project' },
          assignee: null,
        },
        cursor: { createdAt: '2026-12-01T11:00:00.000Z', id: 'task-1' },
      },
    ] as never);

    const result = await service.getTaskFeed(orgId, { limit: 1 });

    expect(repo.findFeed).toHaveBeenCalledWith(orgId, {
      projectId: undefined,
      status: undefined,
      assigneeId: undefined,
      limit: 1,
      cursor: undefined,
    });
    expect(result).toEqual({
      data: [expect.objectContaining({ id: 'task-2' })],
      meta: {
        limit: 1,
        hasMore: true,
        nextCursor: Buffer.from(
          JSON.stringify({
            createdAt: '2026-12-01T12:00:00.000Z',
            id: 'task-2',
          }),
          'utf8',
        ).toString('base64url'),
      },
    });
  });

  it('decodes a cursor and returns no next cursor on the last feed page', async () => {
    const cursor = Buffer.from(
      JSON.stringify({
        createdAt: '2026-12-01T12:00:00.123456Z',
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      }),
      'utf8',
    ).toString('base64url');
    repo.findFeed.mockResolvedValue([
      {
        item: {
          id: 'task-1',
          key: 'PRJ-1',
          title: 'Only',
          status: 'TODO',
          priority: 'MEDIUM',
          dueDate: null,
          createdAt: '2026-12-01T11:00:00.000Z',
          project: { id: 'project-1', key: 'PRJ', name: 'Project' },
          assignee: null,
        },
        cursor: { createdAt: '2026-12-01T11:00:00.000Z', id: 'task-1' },
      },
    ] as never);

    const result = await service.getTaskFeed(orgId, {
      projectId: 'project-1',
      status: ['TODO'],
      assigneeId: 'user-1',
      limit: 20,
      cursor,
    });

    expect(repo.findFeed).toHaveBeenCalledWith(orgId, {
      projectId: 'project-1',
      status: ['TODO'],
      assigneeId: 'user-1',
      limit: 20,
      cursor: {
        createdAt: '2026-12-01T12:00:00.123456Z',
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      },
    });
    expect(result.meta).toEqual({
      limit: 20,
      hasMore: false,
      nextCursor: null,
    });
  });

  it('rejects an invalid feed cursor before querying the repository', async () => {
    await expect(
      service.getTaskFeed(orgId, { limit: 20, cursor: 'not-a-cursor' }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_FAILED',
      details: [{ field: 'cursor', errors: ['Invalid task cursor'] }],
    });
    expect(repo.findFeed).not.toHaveBeenCalled();
  });

  it('retrieves a task with its project key', async () => {
    repo.findById.mockResolvedValue(task);
    projects.getProjectForTask.mockResolvedValue(project);
    const result = await service.getTask(orgId, taskId);
    expect(repo.findById).toHaveBeenCalledWith(orgId, taskId);
    expect(result.key).toBe('TF-1');
    expect(result).not.toHaveProperty('organizationId');
  });

  it('throws when retrieving a missing task', async () => {
    repo.findById.mockResolvedValue(null);
    await expect(service.getTask(orgId, taskId)).rejects.toBeInstanceOf(
      NotFoundAppException,
    );
  });

  it('throws when the task exists but its project cannot be found', async () => {
    repo.findById.mockResolvedValue(task);
    projects.getProjectForTask.mockResolvedValue(null);
    await expect(service.getTask(orgId, taskId)).rejects.toBeInstanceOf(
      NotFoundAppException,
    );
  });

  it('lists project tasks and maps each task to a response', async () => {
    projects.getProjectForTask.mockResolvedValue(project);
    repo.findByProject.mockResolvedValue({
      items: [task, { ...task, id: 'task-2', number: 2 }],
      total: 2,
    });
    const result = await service.getProjectTasks(orgId, projectId, {
      status: ['TODO'],
    });
    expect(repo.findByProject).toHaveBeenCalledWith(orgId, projectId, {
      status: ['TODO'],
      page: 1,
      limit: 20,
      sort: [{ field: 'number', direction: 'desc' }],
    });
    expect(result.data.map((item) => item.key)).toEqual(['TF-1', 'TF-2']);
    expect(result.meta).toEqual({
      page: 1,
      limit: 20,
      total: 2,
      totalPages: 1,
    });
  });

  it('returns an empty page with zero total pages when the project has no tasks', async () => {
    projects.getProjectForTask.mockResolvedValue(project);
    repo.findByProject.mockResolvedValue({ items: [], total: 0 });
    await expect(service.getProjectTasks(orgId, projectId)).resolves.toEqual({
      data: [],
      meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
  });

  it('throws when listing tasks for a missing project', async () => {
    projects.getProjectForTask.mockResolvedValue(null);
    await expect(
      service.getProjectTasks(orgId, projectId),
    ).rejects.toBeInstanceOf(NotFoundAppException);
    expect(repo.findByProject).not.toHaveBeenCalled();
  });

  it('accepts multiple supported filters together', async () => {
    projects.getProjectForTask.mockResolvedValue(project);
    repo.findByProject.mockResolvedValue({ items: [task], total: 1 });
    const filters = {
      status: ['TODO'],
      priority: ['HIGH'],
      assigneeId: 'user-1',
    } as const;
    await expect(
      service.getProjectTasks(orgId, projectId, filters),
    ).resolves.toMatchObject({
      data: [{ id: task.id }],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    expect(repo.findByProject).toHaveBeenCalledWith(orgId, projectId, {
      ...filters,
      page: 1,
      limit: 20,
      sort: [{ field: 'number', direction: 'desc' }],
    });
  });

  it('updates task fields', async () => {
    repo.findById.mockResolvedValue(task);
    projects.getProjectForTask.mockResolvedValue(project);
    repo.update.mockResolvedValue({ ...task, title: 'Updated title' });
    const result = await service.updateTask(
      orgId,
      taskId,
      {
        title: 'Updated title',
      },
      adminActor,
    );
    expect(repo.update).toHaveBeenCalledWith(orgId, taskId, {
      title: 'Updated title',
    });
    expect(result.title).toBe('Updated title');
  });

  it('does not call repository update for a no-op patch', async () => {
    repo.findById.mockResolvedValue(task);
    projects.getProjectForTask.mockResolvedValue(project);
    const result = await service.updateTask(
      orgId,
      taskId,
      {
        title: task.title,
      },
      adminActor,
    );
    expect(repo.update).not.toHaveBeenCalled();
    expect(result.updatedAt).toBe(task.updatedAt);
  });

  it('sends only supplied fields and preserves omitted fields', async () => {
    const original: Task = {
      ...task,
      title: 'Original title',
      description: 'Keep me',
      priority: 'HIGH',
      assigneeId: 'user-1',
      dueDate: '2026-12-31',
    };
    repo.findById.mockResolvedValue(original);
    projects.getProjectForTask.mockResolvedValue(project);
    repo.update.mockImplementation((_org, _id, patch) => ({
      ...original,
      ...patch,
    }));

    const result = await service.updateTask(
      orgId,
      taskId,
      {
        title: 'Renamed title',
      },
      adminActor,
    );

    expect(repo.update).toHaveBeenCalledWith(orgId, taskId, {
      title: 'Renamed title',
    });
    expect(result).toMatchObject({
      title: 'Renamed title',
      description: 'Keep me',
      status: original.status,
      priority: 'HIGH',
      assigneeId: 'user-1',
      dueDate: '2026-12-31',
    });
  });

  it.each([
    ['description', 'Updated description'],
    ['priority', 'LOW'],
    ['assigneeId', 'user-2'],
    ['dueDate', '2027-01-15'],
  ] as const)(
    'updates only %s when a single field is patched',
    async (field, value) => {
      const original: Task = {
        ...task,
        title: 'Original title',
        description: 'Keep me',
        priority: 'HIGH',
        assigneeId: 'user-1',
        dueDate: '2026-12-31',
      };
      const patch = { [field]: value } as TaskPatch;
      repo.findById.mockResolvedValue(original);
      projects.getProjectForTask.mockResolvedValue(project);
      repo.update.mockImplementation((_org, _id, update) => ({
        ...original,
        ...update,
      }));

      const result = await service.updateTask(orgId, taskId, patch, adminActor);

      expect(repo.update).toHaveBeenCalledWith(orgId, taskId, patch);
      expect(result[field]).toBe(value);
      expect(result.title).toBe('Original title');
      expect(result.status).toBe(original.status);
      for (const otherField of [
        'description',
        'priority',
        'assigneeId',
        'dueDate',
      ] as const) {
        if (otherField !== field) {
          expect(result[otherField]).toBe(original[otherField]);
        }
      }
    },
  );

  it.each(['description', 'priority', 'assigneeId', 'dueDate'] as const)(
    'clears %s when null is explicitly supplied',
    async (field) => {
      const original: Task = {
        ...task,
        description: 'Keep me',
        priority: 'HIGH',
        assigneeId: 'user-1',
        dueDate: '2026-12-31',
      };
      const patch = { [field]: null } as TaskPatch;
      repo.findById.mockResolvedValue(original);
      projects.getProjectForTask.mockResolvedValue(project);
      repo.update.mockImplementation((_org, _id, update) => ({
        ...original,
        ...update,
      }));

      const result = await service.updateTask(orgId, taskId, patch, adminActor);

      expect(repo.update).toHaveBeenCalledWith(orgId, taskId, patch);
      expect(result[field]).toBeNull();
      expect(result.title).toBe(original.title);
      expect(result.status).toBe(original.status);
    },
  );

  it('allows a status transition after a partial update', async () => {
    let stored: Task = {
      ...task,
      title: 'Original title',
      description: 'Keep me',
      priority: 'HIGH',
      assigneeId: 'user-1',
      dueDate: '2026-12-31',
    };
    repo.findById.mockImplementation(() => stored);
    projects.getProjectForTask.mockResolvedValue(project);
    repo.update.mockImplementation((_org, _id, patch) => {
      stored = { ...stored, ...patch } as Task;
      return stored;
    });

    const renamed = await service.updateTask(
      orgId,
      taskId,
      {
        title: 'Renamed title',
      },
      adminActor,
    );
    expect(renamed).toMatchObject({
      title: 'Renamed title',
      status: 'TODO',
      description: 'Keep me',
      priority: 'HIGH',
    });

    const moved = await service.updateTask(
      orgId,
      taskId,
      {
        status: 'IN_PROGRESS',
      },
      adminActor,
    );

    expect(repo.update).toHaveBeenLastCalledWith(orgId, taskId, {
      status: 'IN_PROGRESS',
    });
    expect(moved).toMatchObject({
      status: 'IN_PROGRESS',
      title: 'Renamed title',
      description: 'Keep me',
      priority: 'HIGH',
      assigneeId: 'user-1',
      dueDate: '2026-12-31',
    });
  });

  it('throws when updating a missing task', async () => {
    repo.findById.mockResolvedValue(null);
    await expect(
      service.updateTask(orgId, taskId, { title: 'Updated' }, adminActor),
    ).rejects.toBeInstanceOf(NotFoundAppException);
  });

  it('rejects updates when the parent project is archived', async () => {
    repo.findById.mockResolvedValue(task);
    projects.getProjectForTask.mockResolvedValue({
      ...project,
      status: 'ARCHIVED',
    });
    await expect(
      service.updateTask(orgId, taskId, { title: 'Updated' }, adminActor),
    ).rejects.toBeInstanceOf(ProjectArchivedException);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it.each([
    ['TODO', 'IN_PROGRESS'],
    ['IN_PROGRESS', 'TODO'],
    ['IN_PROGRESS', 'IN_REVIEW'],
    ['IN_REVIEW', 'IN_PROGRESS'],
    ['IN_REVIEW', 'DONE'],
    ['DONE', 'IN_PROGRESS'],
  ] as const)('allows status transition %s -> %s', async (from, to) => {
    repo.findById.mockResolvedValue({ ...task, status: from });
    projects.getProjectForTask.mockResolvedValue(project);
    repo.update.mockResolvedValue({ ...task, status: to });
    await expect(
      service.updateTask(orgId, taskId, { status: to }, adminActor),
    ).resolves.toMatchObject({ status: to });
  });

  it.each([
    ['TODO', 'DONE'],
    ['TODO', 'IN_REVIEW'],
    ['IN_PROGRESS', 'DONE'],
    ['IN_REVIEW', 'TODO'],
    ['DONE', 'TODO'],
    ['DONE', 'IN_REVIEW'],
  ] as const)('rejects status transition %s -> %s', async (from, to) => {
    repo.findById.mockResolvedValue({ ...task, status: from });
    projects.getProjectForTask.mockResolvedValue(project);
    await expect(
      service.updateTask(orgId, taskId, { status: to }, adminActor),
    ).rejects.toBeInstanceOf(InvalidStatusTransitionException);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('allows setting a task to its current status as a no-op', async () => {
    repo.findById.mockResolvedValue(task);
    projects.getProjectForTask.mockResolvedValue(project);
    await expect(
      service.updateTask(orgId, taskId, { status: 'TODO' }, adminActor),
    ).resolves.toMatchObject({ status: 'TODO' });
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('throws when the repository cannot find the task during update', async () => {
    repo.findById.mockResolvedValue(task);
    projects.getProjectForTask.mockResolvedValue(project);
    repo.update.mockResolvedValue(null);
    await expect(
      service.updateTask(orgId, taskId, { title: 'Updated' }, adminActor),
    ).rejects.toBeInstanceOf(NotFoundAppException);
  });

  it('deletes a task', async () => {
    repo.findById.mockResolvedValue(task);
    projects.getProjectForTask.mockResolvedValue(project);
    repo.delete.mockResolvedValue(true);
    await expect(
      service.deleteTask(orgId, taskId, adminActor),
    ).resolves.toBeUndefined();
    expect(repo.delete).toHaveBeenCalledWith(orgId, taskId);
  });

  it('throws when deleting a missing task', async () => {
    repo.findById.mockResolvedValue(null);
    await expect(
      service.deleteTask(orgId, taskId, adminActor),
    ).rejects.toBeInstanceOf(NotFoundAppException);
  });

  it('rejects deletion when the parent project is archived', async () => {
    repo.findById.mockResolvedValue(task);
    projects.getProjectForTask.mockResolvedValue({
      ...project,
      status: 'ARCHIVED',
    });
    await expect(
      service.deleteTask(orgId, taskId, adminActor),
    ).rejects.toBeInstanceOf(ProjectArchivedException);
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('throws if the repository reports that deletion failed', async () => {
    repo.findById.mockResolvedValue(task);
    projects.getProjectForTask.mockResolvedValue(project);
    repo.delete.mockResolvedValue(false);
    await expect(
      service.deleteTask(orgId, taskId, adminActor),
    ).rejects.toBeInstanceOf(NotFoundAppException);
  });

  // Phase 4 checkpoint 5: ownership authorization in the service layer.

  const memberCreator = { id: creatorId, role: UserRole.MEMBER };
  const memberAssignee = {
    id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    role: UserRole.MEMBER,
  };
  const memberOutsider = {
    id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
    role: UserRole.MEMBER,
  };
  const foreignTask: Task = {
    ...task,
    createdById: '99999999-9999-4999-8999-999999999999',
    assigneeId: '88888888-8888-4888-8888-888888888888',
  };

  it('returns 404 (not 403) when the organization-scoped lookup misses', async () => {
    repo.findById.mockResolvedValue(null);
    await expect(
      service.updateTask(orgId, taskId, { title: 'Nope' }, memberOutsider),
    ).rejects.toBeInstanceOf(NotFoundAppException);
    await expect(
      service.deleteTask(orgId, taskId, memberOutsider),
    ).rejects.toBeInstanceOf(NotFoundAppException);
    expect(repo.update).not.toHaveBeenCalled();
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('returns 403 when a MEMBER updates a same-tenant task they neither created nor is assigned', async () => {
    repo.findById.mockResolvedValue(foreignTask);
    projects.getProjectForTask.mockResolvedValue(project);
    await expect(
      service.updateTask(orgId, taskId, { title: 'Nope' }, memberOutsider),
    ).rejects.toBeInstanceOf(ForbiddenAppException);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('returns 403 when a MEMBER deletes a task they did not create, even if assigned', async () => {
    repo.findById.mockResolvedValue(foreignTask);
    projects.getProjectForTask.mockResolvedValue(project);
    const assignedOnly: Task = {
      ...foreignTask,
      assigneeId: memberAssignee.id,
    };
    repo.findById.mockResolvedValue(assignedOnly);
    await expect(
      service.deleteTask(orgId, taskId, memberAssignee),
    ).rejects.toBeInstanceOf(ForbiddenAppException);
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('allows a MEMBER creator to update their own task', async () => {
    repo.findById.mockResolvedValue(task);
    projects.getProjectForTask.mockResolvedValue(project);
    repo.update.mockResolvedValue({ ...task, title: 'Mine' });
    await expect(
      service.updateTask(orgId, taskId, { title: 'Mine' }, memberCreator),
    ).resolves.toMatchObject({ title: 'Mine' });
  });

  it('allows a MEMBER assignee to update an assigned legacy (null-creator) task', async () => {
    const legacy: Task = {
      ...foreignTask,
      createdById: null,
      assigneeId: memberAssignee.id,
    };
    repo.findById.mockResolvedValue(legacy);
    projects.getProjectForTask.mockResolvedValue(project);
    repo.update.mockResolvedValue({ ...legacy, title: 'Assigned work' });
    await expect(
      service.updateTask(
        orgId,
        taskId,
        { title: 'Assigned work' },
        memberAssignee,
      ),
    ).resolves.toMatchObject({ title: 'Assigned work' });
  });

  it('forbids a MEMBER from changing assigneeId even on their own task', async () => {
    repo.findById.mockResolvedValue(task);
    projects.getProjectForTask.mockResolvedValue(project);
    await expect(
      service.updateTask(
        orgId,
        taskId,
        { assigneeId: memberAssignee.id },
        memberCreator,
      ),
    ).rejects.toBeInstanceOf(ForbiddenAppException);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('ignores a client-supplied creator id and attributes the verified creator', async () => {
    transactionProjects.findByIdForUpdate.mockResolvedValue(project);
    repo.create.mockResolvedValue(task);
    transactionProjects.update.mockResolvedValue({
      ...project,
      nextTaskNumber: 2,
    });
    await service.createTask(
      orgId,
      projectId,
      { title: 'Spoof attempt', createdById: memberOutsider.id },
      creatorId,
    );
    expect(repo.create).toHaveBeenCalledWith(
      orgId,
      projectId,
      1,
      expect.objectContaining({ createdById: creatorId }),
    );
  });

  // Phase 6 Checkpoint 4: domain-event emission rules.

  describe('domain events', () => {
    const assigneeId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

    function emittedPayloads(event: string): unknown[] {
      return eventEmitter.emit.mock.calls
        .filter(([name]) => name === event)
        .map(([, payload]) => payload);
    }

    it('emits task.created with the committed task fact after creation', async () => {
      transactionProjects.findByIdForUpdate.mockResolvedValue(project);
      repo.create.mockResolvedValue(task);
      transactionProjects.update.mockResolvedValue({
        ...project,
        nextTaskNumber: 2,
      });

      await service.createTask(orgId, projectId, { title: 'T' }, creatorId);

      expect(emittedPayloads(DomainEvents.TASK_CREATED)).toEqual([
        expect.objectContaining({
          orgId,
          taskId,
          projectId,
          createdById: creatorId,
          occurredAt: expect.any(String),
        }),
      ]);
      const [payload] = emittedPayloads(DomainEvents.TASK_CREATED) as [
        { occurredAt: string },
      ];
      expect(Number.isNaN(Date.parse(payload.occurredAt))).toBe(false);
    });

    it('emits nothing when creation fails inside the transaction', async () => {
      transactionProjects.findByIdForUpdate.mockResolvedValue(project);
      repo.create.mockResolvedValue(task);
      // The counter update fails after the insert: the transaction
      // rolls back, so no fact may be published.
      transactionProjects.update.mockResolvedValue(null);

      await expect(
        service.createTask(orgId, projectId, { title: 'T' }, creatorId),
      ).rejects.toBeInstanceOf(NotFoundAppException);
      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('emits one task.created per task only after the bulk transaction succeeds', async () => {
      const secondTask: Task = {
        ...task,
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        number: 2,
      };
      transactionProjects.findByIdForUpdate.mockResolvedValue(project);
      repo.bulkCreate.mockResolvedValue([task, secondTask]);
      transactionProjects.update.mockResolvedValue({
        ...project,
        nextTaskNumber: 3,
      });

      await service.bulkCreateTasks(
        orgId,
        projectId,
        [{ title: 'One' }, { title: 'Two' }],
        creatorId,
      );

      const payloads = emittedPayloads(DomainEvents.TASK_CREATED) as {
        taskId: string;
      }[];
      expect(payloads.map((p) => p.taskId)).toEqual([
        taskId,
        'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      ]);
      // Emission happens after the unit-of-work run has resolved.
      expect(eventEmitter.emit.mock.invocationCallOrder[0]).toBeGreaterThan(
        unitOfWork.run.mock.invocationCallOrder[0],
      );
    });

    it('emits nothing when the bulk transaction fails', async () => {
      transactionProjects.findByIdForUpdate.mockResolvedValue(project);
      repo.bulkCreate.mockRejectedValue(new Error('insert failed'));

      await expect(
        service.bulkCreateTasks(
          orgId,
          projectId,
          [{ title: 'One' }],
          creatorId,
        ),
      ).rejects.toThrow('insert failed');
      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('emits task.updated with before/after changes and task.assigned on assignment', async () => {
      repo.findById.mockResolvedValue(task);
      projects.getProjectForTask.mockResolvedValue(project);
      repo.update.mockResolvedValue({
        ...task,
        status: 'IN_PROGRESS',
        assigneeId,
      });

      await service.updateTask(
        orgId,
        taskId,
        { status: 'IN_PROGRESS', assigneeId },
        adminActor,
      );

      expect(emittedPayloads(DomainEvents.TASK_UPDATED)).toEqual([
        expect.objectContaining({
          orgId,
          taskId,
          projectId,
          changes: {
            status: { from: 'TODO', to: 'IN_PROGRESS' },
            assigneeId: { from: null, to: assigneeId },
          },
        }),
      ]);
      expect(emittedPayloads(DomainEvents.TASK_ASSIGNED)).toEqual([
        expect.objectContaining({
          orgId,
          taskId,
          assigneeId,
          assignedById: adminActor.id,
        }),
      ]);
    });

    it('emits task.updated but not task.assigned when the task is unassigned', async () => {
      const assignedTask: Task = { ...task, assigneeId };
      repo.findById.mockResolvedValue(assignedTask);
      projects.getProjectForTask.mockResolvedValue(project);
      repo.update.mockResolvedValue({ ...assignedTask, assigneeId: null });

      await service.updateTask(orgId, taskId, { assigneeId: null }, adminActor);

      expect(emittedPayloads(DomainEvents.TASK_UPDATED)).toHaveLength(1);
      expect(emittedPayloads(DomainEvents.TASK_ASSIGNED)).toHaveLength(0);
    });

    it('emits nothing for a no-op update', async () => {
      repo.findById.mockResolvedValue(task);
      projects.getProjectForTask.mockResolvedValue(project);

      await service.updateTask(orgId, taskId, { status: 'TODO' }, adminActor);

      expect(repo.update).not.toHaveBeenCalled();
      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('emits nothing when the update write fails', async () => {
      repo.findById.mockResolvedValue(task);
      projects.getProjectForTask.mockResolvedValue(project);
      repo.update.mockResolvedValue(null);

      await expect(
        service.updateTask(orgId, taskId, { title: 'New' }, adminActor),
      ).rejects.toBeInstanceOf(NotFoundAppException);
      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('emits task.deleted only after a successful delete', async () => {
      repo.findById.mockResolvedValue(task);
      projects.getProjectForTask.mockResolvedValue(project);
      repo.delete.mockResolvedValue(true);

      await service.deleteTask(orgId, taskId, adminActor);

      expect(emittedPayloads(DomainEvents.TASK_DELETED)).toEqual([
        expect.objectContaining({ orgId, taskId, projectId }),
      ]);
    });

    it('emits nothing when deletion fails', async () => {
      repo.findById.mockResolvedValue(task);
      projects.getProjectForTask.mockResolvedValue(project);
      repo.delete.mockResolvedValue(false);

      await expect(
        service.deleteTask(orgId, taskId, adminActor),
      ).rejects.toBeInstanceOf(NotFoundAppException);
      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('emits task.assigned when a task is created with an assignee, and not when unassigned', async () => {
      transactionProjects.findByIdForUpdate.mockResolvedValue(project);
      transactionProjects.update.mockResolvedValue({
        ...project,
        nextTaskNumber: 2,
      });
      repo.create.mockResolvedValue({ ...task, assigneeId });

      await service.createTask(
        orgId,
        projectId,
        { title: 'Assigned at birth', assigneeId },
        creatorId,
      );

      expect(emittedPayloads(DomainEvents.TASK_ASSIGNED)).toEqual([
        expect.objectContaining({
          orgId,
          taskId,
          assigneeId,
          assignedById: creatorId,
        }),
      ]);

      eventEmitter.emit.mockClear();
      repo.create.mockResolvedValue(task); // fixture assigneeId is null
      await service.createTask(
        orgId,
        projectId,
        { title: 'Unassigned' },
        creatorId,
      );
      expect(emittedPayloads(DomainEvents.TASK_ASSIGNED)).toHaveLength(0);
    });

    it('emits task.assigned for bulk items created with an assignee only', async () => {
      const secondTask: Task = {
        ...task,
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        number: 2,
        assigneeId: null,
      };
      transactionProjects.findByIdForUpdate.mockResolvedValue(project);
      repo.bulkCreate.mockResolvedValue([{ ...task, assigneeId }, secondTask]);
      transactionProjects.update.mockResolvedValue({
        ...project,
        nextTaskNumber: 3,
      });

      await service.bulkCreateTasks(
        orgId,
        projectId,
        [{ title: 'One', assigneeId }, { title: 'Two' }],
        creatorId,
      );

      expect(emittedPayloads(DomainEvents.TASK_ASSIGNED)).toEqual([
        expect.objectContaining({
          taskId,
          assigneeId,
          assignedById: creatorId,
        }),
      ]);
      expect(emittedPayloads(DomainEvents.TASK_CREATED)).toHaveLength(2);
    });

    it('does not fail a successful operation when a listener throws synchronously', async () => {
      transactionProjects.findByIdForUpdate.mockResolvedValue(project);
      repo.create.mockResolvedValue(task);
      transactionProjects.update.mockResolvedValue({
        ...project,
        nextTaskNumber: 2,
      });
      eventEmitter.emit.mockImplementation(() => {
        throw new Error('listener exploded');
      });

      await expect(
        service.createTask(orgId, projectId, { title: 'T' }, creatorId),
      ).resolves.toMatchObject({ id: taskId });
      expect(fakeLogger.warn).toHaveBeenCalledWith(
        expect.objectContaining({ event: DomainEvents.TASK_CREATED }),
        'domain event listener failed',
      );
    });
  });
});
