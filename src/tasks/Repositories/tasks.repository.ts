import type { PaginatedResult } from '../../common/pagination.js';
import type {
  NewTask,
  Task,
  TaskFeedRecord,
  TaskFeedQuery,
  TaskListQuery,
  TaskPatch,
} from '../tasks.types.js';

export abstract class TasksRepository {
  abstract create(
    orgId: string,
    projectId: string,
    taskNumber: number,
    data: NewTask,
  ): Promise<Task>;
  abstract bulkCreate(
    orgId: string,
    projectId: string,
    firstTaskNumber: number,
    items: readonly NewTask[],
  ): Promise<Task[]>;
  abstract findById(orgId: string, taskId: string): Promise<Task | null>;
  abstract findByProject(
    orgId: string,
    projectId: string,
    query: TaskListQuery,
  ): Promise<PaginatedResult<Task>>;
  abstract findFeed(
    orgId: string,
    query: TaskFeedQuery,
  ): Promise<TaskFeedRecord[]>;
  abstract update(
    orgId: string,
    taskId: string,
    data: TaskPatch,
  ): Promise<Task | null>;
  abstract delete(orgId: string, taskId: string): Promise<boolean>;
  abstract deleteByProject(orgId: string, projectId: string): Promise<void>;
}
