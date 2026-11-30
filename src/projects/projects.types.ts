import type { PaginationOptions } from '../common/pagination.js';
import type { SortTerm } from '../common/sorting.js';

export const PROJECT_SORT_FIELDS = ['name', 'key', 'createdAt'] as const;
export const PROJECT_STATUSES = {
  ACTIVE: 'ACTIVE',
  ARCHIVED: 'ARCHIVED',
} as const;
export const PROJECT_DEFAULT_SORT_QUERY = '-createdAt';
export const PROJECT_DEFAULT_SORT: readonly ProjectSort[] = [
  { field: 'createdAt', direction: 'desc' },
];

export type ProjectSortField = (typeof PROJECT_SORT_FIELDS)[number];
export type ProjectSort = SortTerm<ProjectSortField>;

export type ProjectStatus =
  (typeof PROJECT_STATUSES)[keyof typeof PROJECT_STATUSES];

export interface Project {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly description: string | null;
  readonly status: ProjectStatus;
  readonly createdAt: string;
  readonly updatedAt: string;

  // Internal fields — not part of API responses
  readonly organizationId: string;
  readonly nextTaskNumber: number;
}

export interface NewProject {
  readonly key: string;
  readonly name: string;
  readonly description?: string | null;
}

// Public API update fields. Internal fields stay server-managed.
export type ProjectPatch = Partial<
  Pick<Project, 'name' | 'description' | 'status'>
>;

export type ProjectUpdate = ProjectPatch;

export type ProjectListQuery = PaginationOptions & {
  status?: readonly ProjectStatus[];
  sort?: readonly ProjectSort[];
};

// Internal update shape used by server-side operations such as task numbering.
export type ProjectInternalPatch = ProjectPatch &
  Partial<Pick<Project, 'nextTaskNumber'>>;
