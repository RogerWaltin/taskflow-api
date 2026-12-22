import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import { NotFoundAppException } from '../common/errors/app.exception.js';
import { RequestContextService } from '../common/observability/request-context.js';

import { toPaginatedResponse } from '../common/pagination.js';
import { UnitOfWork } from '../database/unit-of-work.js';
import { ProjectsRepository } from './repositories/projects.repository.js';
import { toProjectResponse } from './projects.mapper.js';

import type { ProjectResponseDto } from './dto/project-response.dto.js';
import type { PaginatedResponseDto } from '../common/pagination.js';
import type {
  NewProject,
  Project,
  ProjectListQuery,
  ProjectUpdate,
} from './projects.types.js';
import { PROJECT_DEFAULT_SORT } from './projects.types.js';

@Injectable()
export class ProjectsService {
  constructor(
    @Inject(ProjectsRepository)
    private readonly projectsRepository: ProjectsRepository,
    @Inject(UnitOfWork)
    private readonly unitOfWork: UnitOfWork,
    private readonly requestContext: RequestContextService,
    @InjectPinoLogger(ProjectsService.name)
    private readonly logger: PinoLogger,
  ) {}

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
    const project = await this.projectsRepository.update(orgId, id, patch);

    if (!project) {
      throw new NotFoundAppException('Project not found');
    }

    return toProjectResponse(project);
  }

  async deleteProject(orgId: string, id: string): Promise<boolean> {
    return this.unitOfWork.run(async ({ projects, tasks }) => {
      // Lock the project row so task creation cannot read the project between
      // the task cleanup and the project deletion.
      const project = await projects.findByIdForUpdate(orgId, id);

      if (!project) {
        throw new NotFoundAppException('Project not found');
      }

      await tasks.deleteByProject(orgId, id);

      const deleted = await projects.delete(orgId, id);

      if (!deleted) {
        throw new NotFoundAppException('Project not found');
      }

      return true;
    });
  }
}
