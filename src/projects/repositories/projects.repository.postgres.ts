import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';

import { ProjectEntity } from '../../database/entities/project.entity.js';
import type { PaginatedResult } from '../../common/pagination.js';
import type {
  NewProject,
  Project,
  ProjectInternalPatch,
  ProjectListQuery,
} from '../projects.types.js';
import { PROJECT_DEFAULT_SORT } from '../projects.types.js';
import { ProjectsRepository } from './projects.repository.js';

const PROJECT_SORT_COLUMNS = {
  name: 'project.name',
  key: 'project.key',
  createdAt: 'project.createdAt',
} as const;

function toProject(entity: ProjectEntity): Project {
  return {
    id: entity.id,
    key: entity.key,
    name: entity.name,
    description: entity.description,
    status: entity.status,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
    organizationId: entity.organizationId,
    nextTaskNumber: entity.nextTaskNumber,
  };
}

@Injectable()
export class PostgresProjectsRepository extends ProjectsRepository {
  constructor(
    @InjectDataSource()
    private readonly source: DataSource | EntityManager,
  ) {
    super();
  }

  private get repository() {
    return this.source.getRepository(ProjectEntity);
  }

  async create(orgId: string, data: NewProject): Promise<Project> {
    const saved = await this.repository.save(
      this.repository.create({
        organizationId: orgId,
        key: data.key,
        name: data.name,
        description: data.description ?? null,
      }),
    );

    const persisted = await this.repository.findOneByOrFail({
      id: saved.id,
      organizationId: orgId,
    });

    return toProject(persisted);
  }

  async findById(orgId: string, id: string): Promise<Project | null> {
    const entity = await this.repository.findOneBy({
      id,
      organizationId: orgId,
    });

    return entity ? toProject(entity) : null;
  }

  async findByIdForUpdate(orgId: string, id: string): Promise<Project | null> {
    const entity = await this.repository.findOne({
      where: { id, organizationId: orgId },
      lock: { mode: 'pessimistic_write' },
    });

    return entity ? toProject(entity) : null;
  }

  async list(
    orgId: string,
    query: ProjectListQuery,
  ): Promise<PaginatedResult<Project>> {
    const builder = this.repository
      .createQueryBuilder('project')
      .where('project.organizationId = :orgId', { orgId });

    if (query.status?.length) {
      builder.andWhere('project.status IN (:...statuses)', {
        statuses: query.status,
      });
    }

    for (const term of query.sort ?? PROJECT_DEFAULT_SORT) {
      builder.addOrderBy(
        PROJECT_SORT_COLUMNS[term.field],
        term.direction === 'asc' ? 'ASC' : 'DESC',
      );
    }

    // Keep pagination deterministic when the requested sort terms tie.
    builder.addOrderBy('project.id', 'ASC');

    const [entities, total] = await builder
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();

    return {
      items: entities.map(toProject),
      total,
    };
  }

  async update(
    orgId: string,
    id: string,
    patch: ProjectInternalPatch,
  ): Promise<Project | null> {
    const entity = await this.repository.findOneBy({
      id,
      organizationId: orgId,
    });

    if (!entity) {
      return null;
    }

    const nextName = patch.name ?? entity.name;
    const nextDescription =
      patch.description !== undefined ? patch.description : entity.description;
    const nextStatus = patch.status ?? entity.status;
    const nextTaskNumber = patch.nextTaskNumber ?? entity.nextTaskNumber;

    const hasChanges =
      nextName !== entity.name ||
      nextDescription !== entity.description ||
      nextStatus !== entity.status ||
      nextTaskNumber !== entity.nextTaskNumber;

    if (!hasChanges) {
      return toProject(entity);
    }

    entity.name = nextName;
    entity.description = nextDescription;
    entity.status = nextStatus;
    entity.nextTaskNumber = nextTaskNumber;

    await this.repository.save(entity);

    const persisted = await this.repository.findOneByOrFail({
      id,
      organizationId: orgId,
    });

    return toProject(persisted);
  }

  async delete(orgId: string, id: string): Promise<boolean> {
    const result = await this.repository.delete({
      id,
      organizationId: orgId,
    });

    return (result.affected ?? 0) > 0;
  }
}
