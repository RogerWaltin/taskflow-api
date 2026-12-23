import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { paginateItems } from '../../common/pagination.js';
import type { PaginatedResult } from '../../common/pagination.js';
import { TasksRepository } from './tasks.repository.js';
import type {
  NewTask,
  ProjectStatistics,
  Task,
  TaskFeedItem,
  TaskFeedQuery,
  TaskFeedRecord,
  TaskListQuery,
  TaskPatch,
  TaskPriority,
} from '../tasks.types.js';
import { TASK_DEFAULT_SORT } from '../tasks.types.js';
import type { ProjectsRepository } from '../../projects/repositories/projects.repository.js';

const PRIORITIES: readonly TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

function compareNullable<T>(
  a: T | null,
  b: T | null,
  compare: (x: T, y: T) => number,
): number {
  if (a === null) return b === null ? 0 : -1;
  if (b === null) return 1;
  return compare(a, b);
}

function timestampMicros(value: string): bigint {
  const match = value.match(
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})\.(\d{3}|\d{6})Z$/,
  );
  if (!match) return BigInt(Date.parse(value)) * 1000n;
  const millis = Date.parse(`${match[1]}.${match[2].slice(0, 3)}Z`);
  const micros = match[2].length === 6 ? Number(match[2].slice(3)) : 0;
  return BigInt(millis) * 1000n + BigInt(micros);
}

function compareFeedCursor(
  a: { createdAt: string; id: string },
  b: { createdAt: string; id: string },
): number {
  const timeDiff = timestampMicros(a.createdAt) - timestampMicros(b.createdAt);
  if (timeDiff !== 0n) return timeDiff > 0n ? 1 : -1;
  // PostgreSQL compares UUID values by their canonical byte order. Comparing
  // normalized UUID strings with code-unit ordering gives the same result;
  // localeCompare can vary with locale collation rules.
  const aId = a.id.toLowerCase();
  const bId = b.id.toLowerCase();
  return aId < bId ? -1 : aId > bId ? 1 : 0;
}

function compareTasks(
  a: Task,
  b: Task,
  sort: NonNullable<TaskListQuery['sort']>,
): number {
  for (const term of sort) {
    let result = 0;
    switch (term.field) {
      case 'number':
        result = a.number - b.number;
        break;
      case 'priority':
        result = compareNullable(
          a.priority,
          b.priority,
          (x, y) => PRIORITIES.indexOf(x) - PRIORITIES.indexOf(y),
        );
        break;
      case 'dueDate':
        result = compareNullable(
          a.dueDate,
          b.dueDate,
          (x, y) => Date.parse(x) - Date.parse(y),
        );
        break;
      case 'createdAt':
        result = compareFeedCursor(
          { createdAt: a.createdAt, id: a.id },
          { createdAt: b.createdAt, id: b.id },
        );
        break;
    }
    if (result !== 0) return term.direction === 'desc' ? -result : result;
  }
  return 0;
}

@Injectable()
export class InMemoryTasksRepository extends TasksRepository {
  constructor(private readonly projects?: ProjectsRepository) {
    super();
  }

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
      createdById: data.createdById ?? null,
      dueDate: data.dueDate ?? null,
      createdAt: now,
      updatedAt: now,
      organizationId: orgId,
    };
    this.tasks.set(task.id, task);
    return task;
  }

  async bulkCreate(
    orgId: string,
    projectId: string,
    firstTaskNumber: number,
    items: readonly NewTask[],
  ): Promise<Task[]> {
    const now = new Date().toISOString();
    const tasks = items.map((data, index): Task => ({
      id: randomUUID(),
      projectId,
      number: firstTaskNumber + index,
      title: data.title,
      description: data.description ?? null,
      status: 'TODO',
      priority: data.priority ?? 'MEDIUM',
      assigneeId: data.assigneeId ?? null,
      createdById: data.createdById ?? null,
      dueDate: data.dueDate ?? null,
      createdAt: now,
      updatedAt: now,
      organizationId: orgId,
    }));
    for (const task of tasks) this.tasks.set(task.id, task);
    return tasks;
  }

  async findById(orgId: string, taskId: string): Promise<Task | null> {
    const task = this.tasks.get(taskId);
    return !task || task.organizationId !== orgId ? null : task;
  }

  async findByProject(
    orgId: string,
    projectId: string,
    query: TaskListQuery,
  ): Promise<PaginatedResult<Task>> {
    const matching = [...this.tasks.values()]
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
    return paginateItems(matching, query);
  }

  async findFeed(
    orgId: string,
    query: TaskFeedQuery,
  ): Promise<TaskFeedRecord[]> {
    const cursor = query.cursor;
    const records = [...this.tasks.values()]
      .filter((task) => task.organizationId === orgId)
      .filter(
        (task) =>
          query.projectId === undefined || task.projectId === query.projectId,
      )
      .filter(
        (task) =>
          query.status === undefined || query.status.includes(task.status),
      )
      .filter(
        (task) =>
          query.assigneeId === undefined ||
          task.assigneeId === query.assigneeId,
      )
      .filter((task) => {
        if (!cursor) return true;
        return (
          compareFeedCursor(
            { createdAt: task.createdAt, id: task.id },
            cursor,
          ) < 0
        );
      })
      .sort(
        (a, b) =>
          -compareFeedCursor(
            { createdAt: a.createdAt, id: a.id },
            { createdAt: b.createdAt, id: b.id },
          ),
      )
      .slice(0, query.limit + 1)
      .map(async (task) => {
        const project = await this.projects?.findById(orgId, task.projectId);
        const item: TaskFeedItem = {
          id: task.id,
          key: project ? `${project.key}-${task.number}` : null,
          title: task.title,
          status: task.status,
          priority: task.priority,
          dueDate: task.dueDate,
          createdAt: task.createdAt,
          project: {
            id: task.projectId,
            key: project?.key ?? null,
            name: project?.name ?? null,
          },
          // The in-memory test double has no user repository. Preserve the
          // assignee identity without inventing a display name.
          assignee: task.assigneeId
            ? { id: task.assigneeId, name: null }
            : null,
        };
        return { item, cursor: { createdAt: task.createdAt, id: task.id } };
      });
    return Promise.all(records);
  }

  async update(
    orgId: string,
    taskId: string,
    data: TaskPatch,
  ): Promise<Task | null> {
    const task = await this.findById(orgId, taskId);
    if (!task) return null;
    const changes = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    ) as TaskPatch;
    const updated: Task = {
      ...task,
      ...changes,
      updatedAt: new Date().toISOString(),
    };
    this.tasks.set(taskId, updated);
    return updated;
  }

  async delete(orgId: string, taskId: string): Promise<boolean> {
    if (!(await this.findById(orgId, taskId))) return false;
    return this.tasks.delete(taskId);
  }

  async deleteByProject(orgId: string, projectId: string): Promise<void> {
    for (const [id, task] of this.tasks) {
      if (task.organizationId === orgId && task.projectId === projectId)
        this.tasks.delete(id);
    }
  }

  /**
   * Test-double equivalent of the PostgreSQL aggregate: only tasks in
   * this organisation and project are counted, grouped by status. The
   * production repository computes the same numbers in SQL.
   */
  async getProjectStatistics(
    orgId: string,
    projectId: string,
  ): Promise<ProjectStatistics> {
    const statistics: ProjectStatistics = {
      totalTasks: 0,
      todo: 0,
      inProgress: 0,
      inReview: 0,
      done: 0,
    };
    for (const task of this.tasks.values()) {
      if (task.organizationId !== orgId || task.projectId !== projectId) {
        continue;
      }
      statistics.totalTasks += 1;
      switch (task.status) {
        case 'TODO':
          statistics.todo += 1;
          break;
        case 'IN_PROGRESS':
          statistics.inProgress += 1;
          break;
        case 'IN_REVIEW':
          statistics.inReview += 1;
          break;
        case 'DONE':
          statistics.done += 1;
          break;
      }
    }
    return statistics;
  }
}
