import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NotFoundAppException } from '../common/errors/app.exception.js';
import { ProjectsService } from './projects.service.js';
import { UnitOfWork } from '../database/unit-of-work.js';
import { ProjectsRepository } from './repositories/projects.repository.js';
import { RequestContextService } from '../common/observability/request-context.js';
import {
  asPinoLogger,
  createFakePinoLogger,
} from '../../test/support/fake-pino-logger.js';
import type { Project } from './projects.types.js';
import { CacheKeys } from '../cache/cache-keys.js';
import type { CacheService } from '../cache/cache.service.js';
import type { ConfigService } from '@nestjs/config';
import type { TasksRepository } from '../tasks/Repositories/tasks.repository.js';
import type { ProjectStatistics } from '../tasks/tasks.types.js';
import { DomainEvents } from '../events/domain-events.constants.js';
import type { EventEmitter2 } from '@nestjs/event-emitter';

describe('ProjectsService', () => {
  const orgId = '11111111-1111-4111-8111-111111111111';
  const projectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const project: Project = {
    id: projectId,
    key: 'TF',
    name: 'TaskFlow',
    description: 'Original',
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    organizationId: orgId,
    nextTaskNumber: 1,
  };
  let service: ProjectsService;
  let projectsRepository: {
    create: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let transactionProjects: {
    findByIdForUpdate: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let transactionTasks: { deleteByProject: ReturnType<typeof vi.fn> };
  let unitOfWork: { run: ReturnType<typeof vi.fn> };
  let tasksRepository: { getProjectStatistics: ReturnType<typeof vi.fn> };
  let cacheService: { getOrSet: ReturnType<typeof vi.fn> };
  let configService: { getOrThrow: ReturnType<typeof vi.fn> };
  let eventEmitter: { emit: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    projectsRepository = {
      create: vi.fn(),
      findById: vi.fn(),
      list: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    };
    transactionProjects = {
      findByIdForUpdate: vi.fn(),
      delete: vi.fn(),
    };
    transactionTasks = { deleteByProject: vi.fn() };
    unitOfWork = {
      run: vi.fn((work: (repositories: unknown) => Promise<unknown>) =>
        work({ projects: transactionProjects, tasks: transactionTasks }),
      ),
    };
    tasksRepository = { getProjectStatistics: vi.fn() };
    // Default fake cache executes the loader (a MISS), like the real
    // CacheService does on an empty cache.
    cacheService = {
      getOrSet: vi.fn(
        async (
          _key: string,
          _ttlSeconds: number,
          loader: () => Promise<unknown>,
        ) => ({ value: await loader(), status: 'MISS' as const }),
      ),
    };
    configService = { getOrThrow: vi.fn().mockReturnValue(60) };
    eventEmitter = { emit: vi.fn().mockReturnValue(true) };
    service = new ProjectsService(
      projectsRepository as unknown as ProjectsRepository,
      tasksRepository as unknown as TasksRepository,
      unitOfWork as unknown as UnitOfWork,
      cacheService as unknown as CacheService,
      configService as unknown as ConfigService,
      new RequestContextService(),
      eventEmitter as unknown as EventEmitter2,
      asPinoLogger(createFakePinoLogger()),
    );
  });

  it('creates a project and returns only public fields', async () => {
    projectsRepository.create.mockResolvedValue(project);
    const result = await service.createProject(orgId, {
      key: 'TF',
      name: 'TaskFlow',
    });
    expect(projectsRepository.create).toHaveBeenCalledWith(orgId, {
      key: 'TF',
      name: 'TaskFlow',
    });
    expect(result).toEqual({
      id: projectId,
      key: 'TF',
      name: 'TaskFlow',
      description: 'Original',
      status: 'ACTIVE',
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
    });
    expect(result).not.toHaveProperty('organizationId');
    expect(result).not.toHaveProperty('nextTaskNumber');
  });

  it('lists projects for an organization with the supplied status filter', async () => {
    projectsRepository.list.mockResolvedValue({ items: [project], total: 1 });
    await expect(
      service.fetchProjects(orgId, { status: ['ACTIVE'] }),
    ).resolves.toEqual({
      data: [
        {
          id: project.id,
          key: project.key,
          name: project.name,
          description: project.description,
          status: project.status,
          createdAt: project.createdAt,
          updatedAt: project.updatedAt,
        },
      ],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    expect(projectsRepository.list).toHaveBeenCalledWith(orgId, {
      status: ['ACTIVE'],
      page: 1,
      limit: 20,
      sort: [{ field: 'createdAt', direction: 'desc' }],
    });
  });

  it('returns an empty page with zero total pages when no projects exist', async () => {
    projectsRepository.list.mockResolvedValue({ items: [], total: 0 });
    await expect(service.fetchProjects(orgId)).resolves.toEqual({
      data: [],
      meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
    expect(projectsRepository.list).toHaveBeenCalledWith(orgId, {
      page: 1,
      limit: 20,
      sort: [{ field: 'createdAt', direction: 'desc' }],
    });
  });

  it.each(['ACTIVE', 'ARCHIVED'] as const)(
    'accepts the valid status filter %s',
    async (status) => {
      projectsRepository.list.mockResolvedValue({ items: [], total: 0 });
      await expect(
        service.fetchProjects(orgId, { status: [status] }),
      ).resolves.toEqual({
        data: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
      });
      expect(projectsRepository.list).toHaveBeenCalledWith(orgId, {
        status: [status],
        page: 1,
        limit: 20,
        sort: [{ field: 'createdAt', direction: 'desc' }],
      });
    },
  );

  it('retrieves one project as a public response', async () => {
    projectsRepository.findById.mockResolvedValue(project);
    const result = await service.fetchOne(orgId, projectId);
    expect(result?.key).toBe('TF');
    expect(result).not.toHaveProperty('organizationId');
  });

  it('throws NotFoundAppException when a project cannot be found', async () => {
    projectsRepository.findById.mockResolvedValue(null);
    await expect(service.fetchOne(orgId, projectId)).rejects.toBeInstanceOf(
      NotFoundAppException,
    );
  });

  it('returns the full internal project for task operations', async () => {
    projectsRepository.findById.mockResolvedValue(project);
    expect(await service.getProjectForTask(orgId, projectId)).toEqual(project);
  });

  it('updates project fields and maps the response', async () => {
    projectsRepository.update.mockResolvedValue({
      ...project,
      name: 'Renamed',
    });
    const result = await service.updateProject(orgId, projectId, {
      name: 'Renamed',
    });
    expect(projectsRepository.update).toHaveBeenCalledWith(orgId, projectId, {
      name: 'Renamed',
    });
    expect(result?.name).toBe('Renamed');
    expect(result).not.toHaveProperty('nextTaskNumber');
  });

  it('throws NotFoundAppException when updating a missing project', async () => {
    projectsRepository.update.mockResolvedValue(null);
    await expect(
      service.updateProject(orgId, projectId, { name: 'Renamed' }),
    ).rejects.toBeInstanceOf(NotFoundAppException);
  });

  it('deletes project tasks before deleting the project inside a transaction', async () => {
    transactionProjects.findByIdForUpdate.mockResolvedValue(project);
    transactionTasks.deleteByProject.mockResolvedValue(undefined);
    transactionProjects.delete.mockResolvedValue(true);
    expect(await service.deleteProject(orgId, projectId)).toBe(true);
    expect(transactionProjects.findByIdForUpdate).toHaveBeenCalledWith(
      orgId,
      projectId,
    );
    expect(transactionTasks.deleteByProject).toHaveBeenCalledWith(
      orgId,
      projectId,
    );
    expect(transactionProjects.delete).toHaveBeenCalledWith(orgId, projectId);
    expect(
      transactionTasks.deleteByProject.mock.invocationCallOrder[0],
    ).toBeLessThan(transactionProjects.delete.mock.invocationCallOrder[0]);
    expect(projectsRepository.delete).not.toHaveBeenCalled();
    // Deletion committed: project.deleted published afterwards.
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      DomainEvents.PROJECT_DELETED,
      expect.objectContaining({ orgId, projectId }),
    );
    expect(eventEmitter.emit.mock.invocationCallOrder[0]).toBeGreaterThan(
      transactionProjects.delete.mock.invocationCallOrder[0],
    );
  });

  // Phase 6 Checkpoint 4: domain-event emission rules.

  describe('domain events', () => {
    it('emits project.archived only on an actual transition to ARCHIVED', async () => {
      projectsRepository.findById.mockResolvedValue(project);
      projectsRepository.update.mockResolvedValue({
        ...project,
        status: 'ARCHIVED',
      });

      await service.updateProject(orgId, projectId, { status: 'ARCHIVED' });

      expect(eventEmitter.emit).toHaveBeenCalledWith(
        DomainEvents.PROJECT_ARCHIVED,
        expect.objectContaining({
          orgId,
          projectId,
          occurredAt: expect.any(String),
        }),
      );
    });

    it('does not emit project.archived when re-archiving an archived project', async () => {
      projectsRepository.findById.mockResolvedValue({
        ...project,
        status: 'ARCHIVED',
      });
      projectsRepository.update.mockResolvedValue({
        ...project,
        status: 'ARCHIVED',
      });

      await service.updateProject(orgId, projectId, { status: 'ARCHIVED' });

      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('does not emit project.archived for non-status updates', async () => {
      projectsRepository.update.mockResolvedValue({
        ...project,
        name: 'Renamed',
      });

      await service.updateProject(orgId, projectId, { name: 'Renamed' });

      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('emits nothing when archiving fails', async () => {
      projectsRepository.findById.mockResolvedValue(project);
      projectsRepository.update.mockResolvedValue(null);

      await expect(
        service.updateProject(orgId, projectId, { status: 'ARCHIVED' }),
      ).rejects.toBeInstanceOf(NotFoundAppException);
      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('emits nothing when project deletion fails inside the transaction', async () => {
      transactionProjects.findByIdForUpdate.mockResolvedValue(null);

      await expect(
        service.deleteProject(orgId, projectId),
      ).rejects.toBeInstanceOf(NotFoundAppException);
      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });
  });

  it('throws and does not delete tasks when the project does not exist', async () => {
    transactionProjects.findByIdForUpdate.mockResolvedValue(null);
    await expect(
      service.deleteProject(orgId, projectId),
    ).rejects.toBeInstanceOf(NotFoundAppException);
    expect(transactionTasks.deleteByProject).not.toHaveBeenCalled();
    expect(transactionProjects.delete).not.toHaveBeenCalled();
  });

  describe('fetchProjectStatistics', () => {
    const statistics: ProjectStatistics = {
      totalTasks: 4,
      todo: 1,
      inProgress: 1,
      inReview: 1,
      done: 1,
    };

    it('verifies ownership, then loads through the cache-aside loader with the tenant key and configured TTL', async () => {
      projectsRepository.findById.mockResolvedValue(project);
      tasksRepository.getProjectStatistics.mockResolvedValue(statistics);

      const result = await service.fetchProjectStatistics(orgId, projectId);

      expect(projectsRepository.findById).toHaveBeenCalledWith(
        orgId,
        projectId,
      );
      expect(tasksRepository.getProjectStatistics).toHaveBeenCalledWith(
        orgId,
        projectId,
      );
      expect(cacheService.getOrSet).toHaveBeenCalledWith(
        CacheKeys.projectStatistics(orgId, projectId),
        60,
        expect.any(Function),
      );
      expect(configService.getOrThrow).toHaveBeenCalledWith(
        'CACHE_TTL_SECONDS',
      );
      expect(result).toEqual({
        statistics: {
          totalTasks: 4,
          todo: 1,
          inProgress: 1,
          inReview: 1,
          done: 1,
        },
        cacheStatus: 'MISS',
      });
    });

    it('still verifies ownership before a cache HIT and does not run the aggregation loader', async () => {
      projectsRepository.findById.mockResolvedValue(project);
      cacheService.getOrSet.mockResolvedValue({
        value: statistics,
        status: 'HIT',
      });

      const result = await service.fetchProjectStatistics(orgId, projectId);

      // The database ownership check runs even when the cache could
      // answer, so a hit never bypasses tenant authorisation.
      expect(projectsRepository.findById).toHaveBeenCalledWith(
        orgId,
        projectId,
      );
      expect(tasksRepository.getProjectStatistics).not.toHaveBeenCalled();
      expect(result.cacheStatus).toBe('HIT');
      expect(result.statistics.totalTasks).toBe(4);
    });

    it('throws 404 for a cross-tenant project without consulting the cache or the aggregate', async () => {
      projectsRepository.findById.mockResolvedValue(null);

      await expect(
        service.fetchProjectStatistics(orgId, projectId),
      ).rejects.toBeInstanceOf(NotFoundAppException);
      expect(cacheService.getOrSet).not.toHaveBeenCalled();
      expect(tasksRepository.getProjectStatistics).not.toHaveBeenCalled();
    });

    it('uses a different cache key for a different organisation', async () => {
      const otherOrgId = '22222222-2222-4222-8222-222222222222';
      projectsRepository.findById.mockResolvedValue({
        ...project,
        organizationId: otherOrgId,
      });
      tasksRepository.getProjectStatistics.mockResolvedValue(statistics);

      await service.fetchProjectStatistics(otherOrgId, projectId);

      expect(cacheService.getOrSet).toHaveBeenCalledWith(
        CacheKeys.projectStatistics(otherOrgId, projectId),
        60,
        expect.any(Function),
      );
      expect(CacheKeys.projectStatistics(otherOrgId, projectId)).not.toBe(
        CacheKeys.projectStatistics(orgId, projectId),
      );
    });
  });

  it('throws when the project disappears before deletion', async () => {
    transactionProjects.findByIdForUpdate.mockResolvedValue(project);
    transactionTasks.deleteByProject.mockResolvedValue(undefined);
    transactionProjects.delete.mockResolvedValue(false);
    await expect(
      service.deleteProject(orgId, projectId),
    ).rejects.toBeInstanceOf(NotFoundAppException);
  });
});
