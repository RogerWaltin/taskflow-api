import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { paginateItems } from '../../common/pagination.js';
import type { PaginatedResult } from '../../common/pagination.js';
import { TasksRepository } from './tasks.repository.js';

import type {
  NewTask,
  Task,
  TaskListQuery,
  TaskPatch,
  TaskPriority,
} from '../tasks.types.js';
import { TASK_DEFAULT_SORT } from '../tasks.types.js';

const TASK_PRIORITY_ORDER: readonly TaskPriority[] = [
  'LOW',
  'MEDIUM',
  'HIGH',
  'URGENT',
];

function compareNullableValues<T>(
  left: T | null,
  right: T | null,
  compare: (leftValue: T, rightValue: T) => number,
): number {
  if (left === null) {
    return right === null ? 0 : -1;
  }

  if (right === null) {
    return 1;
  }

  return compare(left, right);
}

function compareTasks(
  left: Task,
  right: Task,
  sort: NonNullable<TaskListQuery['sort']>,
): number {
  for (const term of sort) {
    const comparison = (() => {
      switch (term.field) {
        case 'number':
          return left.number - right.number;
        case 'priority':
          return compareNullableValues(
            left.priority,
            right.priority,
            (a, b) =>
              TASK_PRIORITY_ORDER.indexOf(a) - TASK_PRIORITY_ORDER.indexOf(b),
          );
        case 'dueDate':
          return compareNullableValues(
            left.dueDate,
            right.dueDate,
            (a, b) => Date.parse(a) - Date.parse(b),
          );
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
export class InMemoryTasksRepository extends TasksRepository {
  private readonly tasks = new Map<string, Task>();

  async create(
    orgId: string,
    projectId: string,
    taskNumber: number,
    data: NewTask,
  ): Promise<Task> {
    const now = new Date().toISOString();

    const task: Task = {
      id: randomUUID(),
      projectId,
      number: taskNumber,
      title: data.title,
      description: data.description ?? null,
      status: 'TODO',
      priority: data.priority ?? 'MEDIUM',
      assigneeId: data.assigneeId ?? null,
      dueDate: data.dueDate ?? null,
      createdAt: now,
      updatedAt: now,
      organizationId: orgId,
    };

    this.tasks.set(task.id, task);

    return task;
  }

  async findById(orgId: string, taskId: string): Promise<Task | null> {
    const task = this.tasks.get(taskId);

    if (!task || task.organizationId !== orgId) {
      return null;
    }

    return task;
  }

  async findByProject(
    orgId: string,
    projectId: string,
    query: TaskListQuery,
  ): Promise<PaginatedResult<Task>> {
    const matchingTasks = [...this.tasks.values()]
      .filter(
        (task) => task.organizationId === orgId && task.projectId === projectId,
      )
      .filter(
        (task) =>
          query.status === undefined || query.status.includes(task.status),
      )
      .filter(
        (task) =>
          query.priority === undefined ||
          (task.priority !== null && query.priority.includes(task.priority)),
      )
      .filter(
        (task) =>
          query.assigneeId === undefined ||
          task.assigneeId === query.assigneeId,
      )
      .filter(
        (task) =>
          query.unassigned === undefined ||
          (query.unassigned
            ? task.assigneeId === null
            : task.assigneeId !== null),
      )
      .sort((a, b) => compareTasks(a, b, query.sort ?? TASK_DEFAULT_SORT));

    return paginateItems(matchingTasks, query);
  }

  async update(
    orgId: string,
    taskId: string,
    data: TaskPatch,
  ): Promise<Task | null> {
    const task = await this.findById(orgId, taskId);

    if (!task) {
      return null;
    }

    // Ignore undefined values so a caller cannot accidentally erase fields.
    const changes = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    ) as TaskPatch;

    const updatedTask: Task = {
      ...task,
      ...changes,
      updatedAt: new Date().toISOString(),
    };

    this.tasks.set(taskId, updatedTask);

    return updatedTask;
  }

  async delete(orgId: string, taskId: string): Promise<boolean> {
    const task = await this.findById(orgId, taskId);

    if (!task) {
      return false;
    }

    return this.tasks.delete(taskId);
  }

  async deleteByProject(orgId: string, projectId: string): Promise<void> {
    for (const [taskId, task] of this.tasks) {
      if (task.organizationId === orgId && task.projectId === projectId) {
        this.tasks.delete(taskId);
      }
    }
  }
}
