import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { ProjectsService } from '../projects/projects.service.js';
import { UnitOfWork } from '../database/unit-of-work.js';
import { TasksRepository } from './Repositories/tasks.repository.js';
import { toTaskResponse } from './tasks.mapper.js';
import { toPaginatedResponse } from '../common/pagination.js';
import { decodeTaskCursor, encodeTaskCursor } from './task-cursor.js';
import { UserRole } from '../users/user-role.enum.js';
import {
  canDeleteTask,
  canModifyTask,
  type TaskActor,
} from './tasks.policy.js';

import type { PaginatedResponseDto } from '../common/pagination.js';
import type { TaskResponseDto } from './dto/task-response.dto.js';
import type {
  NewTask,
  Task,
  TaskFeedItem,
  TaskFeedQuery,
  TaskFilters,
  TaskListQuery,
  TaskPatch,
  TaskStatus,
} from './tasks.types.js';
import { TASK_DEFAULT_SORT } from './tasks.types.js';

const ALLOWED_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  TODO: ['IN_PROGRESS'],
  IN_PROGRESS: ['TODO', 'IN_REVIEW'],
  IN_REVIEW: ['IN_PROGRESS', 'DONE'],
  DONE: ['IN_PROGRESS'],
};

export interface TaskFeedResponse {
  data: TaskFeedItem[];
  meta: { limit: number; hasMore: boolean; nextCursor: string | null };
}

@Injectable()
export class TasksService {
  constructor(
    @Inject(TasksRepository) private readonly tasksRepository: TasksRepository,
    private readonly projectsService: ProjectsService,
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork,
  ) {}

  async createTask(
    orgId: string,
    projectId: string,
    data: NewTask,
    createdById: string,
  ): Promise<TaskResponseDto> {
    // Creator attribution always comes from the verified identity
    // parameter, never from client-supplied data.
    const taskData: NewTask = {
      title: data.title,
      description: data.description,
      priority: data.priority ?? 'MEDIUM',
      assigneeId: data.assigneeId,
      createdById,
      dueDate: data.dueDate,
    };
    return this.unitOfWork.run(async ({ projects, tasks }) => {
      const project = await projects.findByIdForUpdate(orgId, projectId);
      if (!project) throw new NotFoundException('Project not found');
      if (project.status === 'ARCHIVED')
        throw new ConflictException(
          'Cannot create tasks in an archived project',
        );
      const taskNumber = project.nextTaskNumber;
      const task = await tasks.create(orgId, projectId, taskNumber, taskData);
      const updatedProject = await projects.update(orgId, projectId, {
        nextTaskNumber: taskNumber + 1,
      });
      if (!updatedProject) throw new NotFoundException('Project not found');
      return toTaskResponse(task, project.key);
    });
  }

  async bulkCreateTasks(
    orgId: string,
    projectId: string,
    items: readonly NewTask[],
    createdById: string,
  ): Promise<TaskResponseDto[]> {
    const attributedItems: NewTask[] = items.map((item) => ({
      title: item.title,
      description: item.description,
      priority: item.priority,
      assigneeId: item.assigneeId,
      createdById,
      dueDate: item.dueDate,
    }));
    return this.unitOfWork.run(async ({ projects, tasks }) => {
      const project = await projects.findByIdForUpdate(orgId, projectId);
      if (!project) throw new NotFoundException('Project not found');
      if (project.status === 'ARCHIVED') {
        throw new ConflictException(
          'Cannot create tasks in an archived project',
        );
      }

      const created = await tasks.bulkCreate(
        orgId,
        projectId,
        project.nextTaskNumber,
        attributedItems,
      );
      const updatedProject = await projects.update(orgId, projectId, {
        nextTaskNumber: project.nextTaskNumber + items.length,
      });
      if (!updatedProject) throw new NotFoundException('Project not found');

      return created.map((task) => toTaskResponse(task, project.key));
    });
  }

  async getTaskFeed(
    orgId: string,
    filters: {
      projectId?: string;
      status?: readonly TaskStatus[];
      assigneeId?: string;
      limit: number;
      cursor?: string;
    },
  ): Promise<TaskFeedResponse> {
    const query: TaskFeedQuery = {
      projectId: filters.projectId,
      status: filters.status,
      assigneeId: filters.assigneeId,
      limit: filters.limit,
      cursor: decodeTaskCursor(filters.cursor),
    };
    const fetched = await this.tasksRepository.findFeed(orgId, query);
    const hasMore = fetched.length > filters.limit;
    const page = hasMore ? fetched.slice(0, filters.limit) : fetched;
    const data = page.map((record) => record.item);
    const last = page.at(-1);
    return {
      data,
      meta: {
        limit: filters.limit,
        hasMore,
        nextCursor: hasMore && last ? encodeTaskCursor(last.cursor) : null,
      },
    };
  }

  async getTask(orgId: string, taskId: string): Promise<TaskResponseDto> {
    const task = await this.tasksRepository.findById(orgId, taskId);
    if (!task) throw new NotFoundException('Task not found');
    const project = await this.projectsService.getProjectForTask(
      orgId,
      task.projectId,
    );
    if (!project) throw new NotFoundException('Task not found');
    return toTaskResponse(task, project.key);
  }

  async getProjectTasks(
    orgId: string,
    projectId: string,
    filters: TaskFilters &
      Partial<Pick<TaskListQuery, 'page' | 'limit' | 'sort'>> = {},
  ): Promise<PaginatedResponseDto<TaskResponseDto>> {
    const project = await this.projectsService.getProjectForTask(
      orgId,
      projectId,
    );
    if (!project) throw new NotFoundException('Project not found');
    const query: TaskListQuery = {
      ...filters,
      page: filters.page ?? 1,
      limit: filters.limit ?? 20,
      sort: filters.sort ?? TASK_DEFAULT_SORT,
    };
    const result = await this.tasksRepository.findByProject(
      orgId,
      projectId,
      query,
    );
    const data = result.items.map((task) => toTaskResponse(task, project.key));
    return toPaginatedResponse(data, result.total, query);
  }

  async updateTask(
    orgId: string,
    taskId: string,
    data: TaskPatch,
    actor: TaskActor,
  ): Promise<TaskResponseDto> {
    // Organization-scoped lookup first: another tenant's task is a 404,
    // while a same-tenant task the actor may not modify is a 403.
    const task = await this.tasksRepository.findById(orgId, taskId);
    if (!task) throw new NotFoundException('Task not found');
    const project = await this.projectsService.getProjectForTask(
      orgId,
      task.projectId,
    );
    if (!project) throw new NotFoundException('Task not found');
    if (!canModifyTask(actor, task)) {
      throw new ForbiddenException('Not allowed to modify this task');
    }
    if (
      actor.role === UserRole.MEMBER &&
      data.assigneeId !== undefined &&
      data.assigneeId !== task.assigneeId
    ) {
      throw new ForbiddenException('Members cannot change the assignee');
    }
    if (project.status === 'ARCHIVED')
      throw new ConflictException('Cannot modify tasks in an archived project');
    if (
      data.status !== undefined &&
      data.status !== task.status &&
      !ALLOWED_TRANSITIONS[task.status].includes(data.status)
    ) {
      throw new UnprocessableEntityException(
        `Cannot move task from ${task.status} to ${data.status}`,
      );
    }
    const patch: TaskPatch = {};
    if (data.title !== undefined) patch.title = data.title;
    if (data.description !== undefined) patch.description = data.description;
    if (data.status !== undefined) patch.status = data.status;
    if (data.priority !== undefined) patch.priority = data.priority;
    if (data.assigneeId !== undefined) patch.assigneeId = data.assigneeId;
    if (data.dueDate !== undefined) patch.dueDate = data.dueDate;
    const hasChanges = Object.entries(patch).some(
      ([field, value]) =>
        value !== undefined && value !== task[field as keyof Task],
    );
    if (!hasChanges) return toTaskResponse(task, project.key);
    const updatedTask = await this.tasksRepository.update(orgId, taskId, patch);
    if (!updatedTask) throw new NotFoundException('Task not found');
    return toTaskResponse(updatedTask, project.key);
  }

  async deleteTask(
    orgId: string,
    taskId: string,
    actor: TaskActor,
  ): Promise<void> {
    const task = await this.tasksRepository.findById(orgId, taskId);
    if (!task) throw new NotFoundException('Task not found');
    const project = await this.projectsService.getProjectForTask(
      orgId,
      task.projectId,
    );
    if (!project) throw new NotFoundException('Task not found');
    if (!canDeleteTask(actor, task)) {
      throw new ForbiddenException('Not allowed to delete this task');
    }
    if (project.status === 'ARCHIVED')
      throw new ConflictException('Cannot delete tasks in an archived project');
    const deleted = await this.tasksRepository.delete(orgId, taskId);
    if (!deleted) throw new NotFoundException('Task not found');
  }
}
