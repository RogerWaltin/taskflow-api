import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import { DomainEvents } from '../events/domain-events.constants.js';
import type { DomainEventName } from '../events/domain-events.constants.js';
import type { DomainEventPayloads } from '../events/domain-events.types.js';

import { NotFoundAppException } from '../common/errors/app.exception.js';
import { RequestContextService } from '../common/observability/request-context.js';

import { CacheKeys } from '../cache/cache-keys.js';
import { CacheService } from '../cache/cache.service.js';
import type { CacheStatus } from '../cache/cache.service.js';
import { toPaginatedResponse } from '../common/pagination.js';
import { UnitOfWork } from '../database/unit-of-work.js';
import { TasksRepository } from '../tasks/Repositories/tasks.repository.js';
import { ProjectsRepository } from './repositories/projects.repository.js';
import {
  toProjectResponse,
  toProjectStatisticsResponse,
} from './projects.mapper.js';

import type { ProjectResponseDto } from './dto/project-response.dto.js';
import type { ProjectStatisticsResponseDto } from './dto/project-statistics-response.dto.js';
import type { PaginatedResponseDto } from '../common/pagination.js';
import type {
  NewProject,
  Project,
  ProjectListQuery,
  ProjectUpdate,
} from './projects.types.js';
import { PROJECT_DEFAULT_SORT } from './projects.types.js';

export interface ProjectStatisticsResult {
  statistics: ProjectStatisticsResponseDto;
  cacheStatus: CacheStatus;
}

@Injectable()
export class ProjectsService {
  constructor(
    @Inject(ProjectsRepository)
    private readonly projectsRepository: ProjectsRepository,
    @Inject(TasksRepository)
    private readonly tasksRepository: TasksRepository,
    @Inject(UnitOfWork)
    private readonly unitOfWork: UnitOfWork,
    private readonly cacheService: CacheService,
    private readonly configService: ConfigService,
    private readonly requestContext: RequestContextService,
    private readonly eventEmitter: EventEmitter2,
    @InjectPinoLogger(ProjectsService.name)
    private readonly logger: PinoLogger,
  ) {}

  /**
   * Publishes a domain event after its database operation has
   * succeeded (for deletion: after `UnitOfWork.run` resolves, i.e.
   * after commit — never from inside the transaction callback).
   * Listener failures are logged and swallowed here as a second
   * line of defence (listeners also guard themselves) so an
   * already-successful operation can never fail because of one.
   */
  private emitDomainEvent<E extends DomainEventName>(
    event: E,
    payload: DomainEventPayloads[E],
  ): void {
    try {
      this.eventEmitter.emit(event, payload);
    } catch (error) {
      this.logger.warn(
        {
          event,
          errorName: error instanceof Error ? error.name : 'UnknownError',
          errorMessage: error instanceof Error ? error.message : undefined,
        },
        'domain event listener failed',
      );
    }
  }

  async fetchProjects(
    orgId: string,
    query: Partial<ProjectListQuery> = {},
  ): Promise<PaginatedResponseDto<ProjectResponseDto>> {
    const pagination: ProjectListQuery = {
      ...query,
      page: query.page ?? 1,
      limit: query.limit ?? 20,
      sort: query.sort ?? PROJECT_DEFAULT_SORT,
    };
    const result = await this.projectsRepository.list(orgId, pagination);
    const data = result.items.map(toProjectResponse);

    return toPaginatedResponse(data, result.total, pagination);
  }

  async fetchOne(orgId: string, id: string): Promise<ProjectResponseDto> {
    const project = await this.projectsRepository.findById(orgId, id);

    if (!project) {
      throw new NotFoundAppException('Project not found');
    }

    return toProjectResponse(project);
  }

  /**
   * Project statistics through cache-aside.
   *
   * Ownership is verified against the database on every request —
   * before the cache is consulted — so a cache hit can never leak
   * statistics to a caller from another organisation, and a
   * cross-tenant id is indistinguishable from a missing project
   * (404, the existing behaviour). The org-scoped repository lookup
   * is one indexed primary-key read. Only then does
   * `CacheKeys.projectStatistics` (which also embeds the org id) and
   * the aggregate query run.
   */
  async fetchProjectStatistics(
    orgId: string,
    id: string,
  ): Promise<ProjectStatisticsResult> {
    const project = await this.projectsRepository.findById(orgId, id);

    if (!project) {
      throw new NotFoundAppException('Project not found');
    }

    const ttlSeconds =
      this.configService.getOrThrow<number>('CACHE_TTL_SECONDS');
    const { value, status } = await this.cacheService.getOrSet(
      CacheKeys.projectStatistics(orgId, id),
      ttlSeconds,
      () => this.tasksRepository.getProjectStatistics(orgId, id),
    );

    return {
      statistics: toProjectStatisticsResponse(value),
      cacheStatus: status,
    };
  }

  async getProjectForTask(orgId: string, id: string): Promise<Project | null> {
    return this.projectsRepository.findById(orgId, id);
  }

  async createProject(
    orgId: string,
    data: NewProject,
  ): Promise<ProjectResponseDto> {
    const project = await this.projectsRepository.create(orgId, data);
    this.logger.info(
      { reqId: this.requestContext.getRequestId(), projectId: project.id },
      'project created',
    );
    return toProjectResponse(project);
  }

  async updateProject(
    orgId: string,
    id: string,
    patch: ProjectUpdate,
  ): Promise<ProjectResponseDto> {
    // Only a status patch can archive the project; read the current
    // row first so the event fires on an actual transition, not on a
    // redundant re-archive. A missing project still surfaces as the
    // existing 404 from the update below.
    const existing =
      patch.status !== undefined
        ? await this.projectsRepository.findById(orgId, id)
        : null;
    const project = await this.projectsRepository.update(orgId, id, patch);

    if (!project) {
      throw new NotFoundAppException('Project not found');
    }

    if (
      existing &&
      existing.status !== 'ARCHIVED' &&
      project.status === 'ARCHIVED'
    ) {
      this.emitDomainEvent(DomainEvents.PROJECT_ARCHIVED, {
        orgId,
        requestId: this.requestContext.getRequestId(),
        occurredAt: new Date().toISOString(),
        projectId: id,
      });
    }

    return toProjectResponse(project);
  }

  async deleteProject(orgId: string, id: string): Promise<boolean> {
    const deleted = await this.unitOfWork.run(async ({ projects, tasks }) => {
      // Lock the project row so task creation cannot read the project between
      // the task cleanup and the project deletion.
      const project = await projects.findByIdForUpdate(orgId, id);

      if (!project) {
        throw new NotFoundAppException('Project not found');
      }

      await tasks.deleteByProject(orgId, id);

      const projectDeleted = await projects.delete(orgId, id);

      if (!projectDeleted) {
        throw new NotFoundAppException('Project not found');
      }

      return true;
    });

    // The transaction has committed (`run` resolved): safe to publish.
    this.emitDomainEvent(DomainEvents.PROJECT_DELETED, {
      orgId,
      requestId: this.requestContext.getRequestId(),
      occurredAt: new Date().toISOString(),
      projectId: id,
    });
    return deleted;
  }
}
