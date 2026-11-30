import type { PaginationOptions } from '../common/pagination.js';
import type { SortTerm } from '../common/sorting.js';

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

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';

export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface Task {
  id: string;
  projectId: string;
  number: number;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority | null;
  assigneeId: string | null;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
  organizationId: string;
}

export type NewTask = Pick<Task, 'title'> &
  Partial<Pick<Task, 'description' | 'priority' | 'assigneeId' | 'dueDate'>>;

export type TaskPatch = Partial<NewTask> & {
  status?: TaskStatus;
};

export interface TaskFilters {
  status?: readonly TaskStatus[];
  priority?: readonly TaskPriority[];
  assigneeId?: string;
  unassigned?: boolean;
}

export type TaskListQuery = TaskFilters &
  PaginationOptions & {
    sort?: readonly TaskSort[];
  };
