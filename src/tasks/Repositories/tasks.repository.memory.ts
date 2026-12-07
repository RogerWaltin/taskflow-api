import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { paginateItems } from '../../common/pagination.js';
import type { PaginatedResult } from '../../common/pagination.js';
import { TasksRepository } from './tasks.repository.js';
import type { NewTask, Task, TaskFeedItem, TaskFeedQuery, TaskFeedRecord, TaskListQuery, TaskPatch, TaskPriority } from '../tasks.types.js';
import { TASK_DEFAULT_SORT } from '../tasks.types.js';
import type { ProjectsRepository } from '../../projects/repositories/projects.repository.js';

const PRIORITIES: readonly TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

function compareNullable<T>(a: T | null, b: T | null, compare: (x: T, y: T) => number): number {
  if (a === null) return b === null ? 0 : -1;
  if (b === null) return 1;
  return compare(a, b);
}

function compareTasks(a: Task, b: Task, sort: NonNullable<TaskListQuery['sort']>): number {
  for (const term of sort) {
    let result = 0;
    switch (term.field) {
      case 'number': result = a.number - b.number; break;
      case 'priority': result = compareNullable(a.priority, b.priority, (x, y) => PRIORITIES.indexOf(x) - PRIORITIES.indexOf(y)); break;
      case 'dueDate': result = compareNullable(a.dueDate, b.dueDate, (x, y) => Date.parse(x) - Date.parse(y)); break;
      case 'createdAt': result = Date.parse(a.createdAt) - Date.parse(b.createdAt); break;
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

  async create(orgId: string, projectId: string, taskNumber: number, data: NewTask): Promise<Task> {
    const now = new Date().toISOString();
    const task: Task = {
      id: randomUUID(), projectId, number: taskNumber, title: data.title,
      description: data.description ?? null, status: 'TODO', priority: data.priority ?? 'MEDIUM',
      assigneeId: data.assigneeId ?? null, dueDate: data.dueDate ?? null,
      createdAt: now, updatedAt: now, organizationId: orgId,
    };
    this.tasks.set(task.id, task);
    return task;
  }

  async findById(orgId: string, taskId: string): Promise<Task | null> {
    const task = this.tasks.get(taskId);
    return !task || task.organizationId !== orgId ? null : task;
  }

  async findByProject(orgId: string, projectId: string, query: TaskListQuery): Promise<PaginatedResult<Task>> {
    const matching = [...this.tasks.values()]
      .filter((task) => task.organizationId === orgId && task.projectId === projectId)
      .filter((task) => query.status === undefined || query.status.includes(task.status))
      .filter((task) => query.priority === undefined || (task.priority !== null && query.priority.includes(task.priority)))
      .filter((task) => query.assigneeId === undefined || task.assigneeId === query.assigneeId)
      .filter((task) => query.unassigned === undefined || (query.unassigned ? task.assigneeId === null : task.assigneeId !== null))
      .sort((a, b) => compareTasks(a, b, query.sort ?? TASK_DEFAULT_SORT));
    return paginateItems(matching, query);
  }

  async findFeed(orgId: string, query: TaskFeedQuery): Promise<TaskFeedRecord[]> {
    const cursorTime = query.cursor ? Date.parse(query.cursor.createdAt) : undefined;
    const records = [...this.tasks.values()]
      .filter((task) => task.organizationId === orgId)
      .filter((task) => query.projectId === undefined || task.projectId === query.projectId)
      .filter((task) => query.status === undefined || query.status.includes(task.status))
      .filter((task) => query.assigneeId === undefined || task.assigneeId === query.assigneeId)
      .filter((task) => cursorTime === undefined || Date.parse(task.createdAt) < cursorTime ||
        (Date.parse(task.createdAt) === cursorTime && task.id < (query.cursor?.id ?? '')))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id))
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
          assignee: task.assigneeId ? { id: task.assigneeId, name: null } : null,
        };
        return { item, cursor: { createdAt: task.createdAt, id: task.id } };
      });
    return Promise.all(records);
  }

  async update(orgId: string, taskId: string, data: TaskPatch): Promise<Task | null> {
    const task = await this.findById(orgId, taskId);
    if (!task) return null;
    const changes = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)) as TaskPatch;
    const updated: Task = { ...task, ...changes, updatedAt: new Date().toISOString() };
    this.tasks.set(taskId, updated);
    return updated;
  }

  async delete(orgId: string, taskId: string): Promise<boolean> {
    if (!(await this.findById(orgId, taskId))) return false;
    return this.tasks.delete(taskId);
  }

  async deleteByProject(orgId: string, projectId: string): Promise<void> {
    for (const [id, task] of this.tasks) {
      if (task.organizationId === orgId && task.projectId === projectId) this.tasks.delete(id);
    }
  }
}
