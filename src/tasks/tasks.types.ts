import type { PaginationOptions } from '../common/pagination.js';
import type { SortTerm } from '../common/sorting.js';
import type { TaskCursor } from './task-cursor.js';

export const TASK_SORT_FIELDS = [
  'number',
  'priority',
  'dueDate',
  'createdAt',
] as const;
export const TASK_DEFAULT_SORT_QUERY = '-number';
export const TASK_DEFAULT_SORT: readonly TaskSort[] = [
  { field: 'number', direction: 'desc' },
];

export type TaskSortField = (typeof TASK_SORT_FIELDS)[number];
export type TaskSort = SortTerm<TaskSortField>;

export const TASK_STATUSES = {
  TODO: 'TODO',
  IN_PROGRESS: 'IN_PROGRESS',
  IN_REVIEW: 'IN_REVIEW',
  DONE: 'DONE',
} as const;

export const TASK_PRIORITIES = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  URGENT: 'URGENT',
} as const;

export type TaskStatus = (typeof TASK_STATUSES)[keyof typeof TASK_STATUSES];
export type TaskPriority =
  (typeof TASK_PRIORITIES)[keyof typeof TASK_PRIORITIES];

export interface Task {
  id: string;
  projectId: string;
  number: number;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority | null;
  assigneeId: string | null;
  createdById: string | null;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
  organizationId: string;
}

export type NewTask = Pick<Task, 'title'> &
  Partial<
    Pick<
      Task,
      'description' | 'priority' | 'assigneeId' | 'dueDate' | 'createdById'
    >
  >;

/**
 * Updatable task fields. createdById is deliberately excluded: creator
 * attribution is set once at creation from the verified identity and
 * can never be patched by a client.
 */
export type TaskPatch = Partial<
  Pick<Task, 'title' | 'description' | 'priority' | 'assigneeId' | 'dueDate'>
> & { status?: TaskStatus };

/**
 * Aggregate task counts for one project. Field names are the public
 * statistics shape; the per-status fields map onto `TASK_STATUSES`
 * (TODO → todo, IN_PROGRESS → inProgress, IN_REVIEW → inReview,
 * DONE → done) and are produced by database aggregation, never by
 * counting loaded task rows in application code.
 */
export interface ProjectStatistics {
  totalTasks: number;
  todo: number;
  inProgress: number;
  inReview: number;
  done: number;
}

export interface TaskFilters {
  status?: readonly TaskStatus[];
  priority?: readonly TaskPriority[];
  assigneeId?: string;
  unassigned?: boolean;
}

export type TaskListQuery = TaskFilters &
  PaginationOptions & { sort?: readonly TaskSort[] };

export interface TaskFeedQuery {
  projectId?: string;
  status?: readonly TaskStatus[];
  assigneeId?: string;
  limit: number;
  cursor?: TaskCursor;
}

export interface TaskFeedRecord {
  item: TaskFeedItem;
  cursor: TaskCursor;
}

export interface TaskFeedItem {
  id: string;
  key: string | null;
  title: string;
  status: TaskStatus;
  priority: TaskPriority | null;
  dueDate: string | null;
  createdAt: string;
  project: { id: string; key: string | null; name: string | null };
  assignee: { id: string; name: string | null } | null;
}
