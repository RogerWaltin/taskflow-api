import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { paginateItems } from '../../common/pagination.js';
import { ProjectsRepository } from './projects.repository.js';
import type {
  NewProject,
  Project,
  ProjectInternalPatch,
  ProjectListQuery,
} from '../projects.types.js';
import { PROJECT_DEFAULT_SORT } from '../projects.types.js';

function compareProjects(
  left: Project,
  right: Project,
  sort: NonNullable<ProjectListQuery['sort']>,
): number {
  for (const term of sort) {
    const comparison = (() => {
      switch (term.field) {
        case 'name':
          return left.name.localeCompare(right.name);
        case 'key':
          return left.key.localeCompare(right.key);
        case 'createdAt':
          return Date.parse(left.createdAt) - Date.parse(right.createdAt);
      }
    })();

    if (comparison !== 0) {
      return term.direction === 'desc' ? -comparison : comparison;
    }
  }

  return 0;
}

@Injectable()
export class InMemoryProjectsRepository extends ProjectsRepository {
  private readonly projects = new Map<string, Project>();

  async create(orgId: string, data: NewProject): Promise<Project> {
    const now = new Date().toISOString();

    const project: Project = {
      id: randomUUID(),
      organizationId: orgId,
      key: data.key,
      name: data.name,
      description: data.description ?? null,
      status: 'ACTIVE',
      nextTaskNumber: 1,
      createdAt: now,
      updatedAt: now,
    };

    this.projects.set(project.id, project);
    return project;
  }

  async findById(orgId: string, id: string): Promise<Project | null> {
    const project = this.projects.get(id) ?? null;

    if (!project || project.organizationId !== orgId) {
      return null;
    }

    return project;
  }

  async findByIdForUpdate(orgId: string, id: string): Promise<Project | null> {
    // The in-memory store has no row locks; transaction isolation is simulated
    // by the in-memory unit of work.
    return this.findById(orgId, id);
  }

  async list(orgId: string, query: ProjectListQuery) {
    const matchingProjects = [...this.projects.values()]
      .filter(
        (project) =>
          project.organizationId === orgId &&
          (query.status === undefined || query.status.includes(project.status)),
      )
      .sort((a, b) =>
        compareProjects(a, b, query.sort ?? PROJECT_DEFAULT_SORT),
      );

    return paginateItems(matchingProjects, query);
  }

  async update(
    orgId: string,
    id: string,
    patch: ProjectInternalPatch,
  ): Promise<Project | null> {
    const project = await this.findById(orgId, id);

    if (!project) {
      return null;
    }

    const hasChanges =
      (patch.name !== undefined && patch.name !== project.name) ||
      (patch.description !== undefined &&
        patch.description !== project.description) ||
      (patch.status !== undefined && patch.status !== project.status) ||
      (patch.nextTaskNumber !== undefined &&
        patch.nextTaskNumber !== project.nextTaskNumber);

    const updatedProject: Project = {
      ...project,
      status: patch.status ?? project.status,
      description:
        patch.description !== undefined
          ? patch.description
          : project.description,
      name: patch.name ?? project.name,
      nextTaskNumber: patch.nextTaskNumber ?? project.nextTaskNumber,
      updatedAt: hasChanges ? new Date().toISOString() : project.updatedAt,
    };

    this.projects.set(id, updatedProject);
    return updatedProject;
  }

  async delete(orgId: string, id: string): Promise<boolean> {
    const project = await this.findById(orgId, id);

    if (!project) {
      return false;
    }

    this.projects.delete(id);
    return true;
  }
}
