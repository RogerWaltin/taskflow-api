import { Injectable } from '@nestjs/common';

import { UnauthenticatedException } from '../../common/errors/app.exception.js';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import type { EntityManager } from 'typeorm';

import { TaskEntity } from '../../database/entities/task.entity.js';
import { UserEntity } from '../../database/entities/user.entity.js';
import type { PaginatedResult } from '../../common/pagination.js';
import type {
  NewTask,
  ProjectStatistics,
  Task,
  TaskFeedItem,
  TaskFeedRecord,
  TaskFeedQuery,
  TaskListQuery,
  TaskPatch,
} from '../tasks.types.js';
import { TASK_DEFAULT_SORT, TASK_STATUSES } from '../tasks.types.js';
import { TasksRepository } from './tasks.repository.js';

const TASK_SORT_COLUMNS = {
  number: 'task.number',
  priority: 'task.priorityRank',
  dueDate: 'task.dueDate',
  createdAt: 'task.createdAt',
} as const;

function toTask(entity: TaskEntity): Task {
  return {
    id: entity.id,
    projectId: entity.projectId,
    number: entity.number,
    title: entity.title,
    description: entity.description,
    status: entity.status,
    priority: entity.priority,
    assigneeId: entity.assigneeId,
    createdById: entity.createdById,
    dueDate: entity.dueDate ? entity.dueDate.toISOString() : null,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
    organizationId: entity.organizationId,
  };
}

@Injectable()
export class PostgresTasksRepository extends TasksRepository {
  constructor(
    @InjectDataSource() private readonly source: DataSource | EntityManager,
  ) {
    super();
  }

  private get repository() {
    return this.source.getRepository(TaskEntity);
  }

  /**
   * The creator id comes from a JWT claim. JwtAuthGuard verifies the
   * token statelessly, so the user may have been deleted or deactivated
   * after issuance; inserting it would fail the created_by_id FK as an
   * opaque 500. Resolve that here as an authentication failure instead:
   * the creator must exist, be active, and belong to this organization.
   * (A delete racing this check still hits the FK inside the caller's
   * transaction, which rolls back — bounded by the short token TTL.)
   */
  private async assertCreatorUsable(
    orgId: string,
    createdById: string | null | undefined,
  ): Promise<void> {
    if (!createdById) return;
    const creator = await this.source
      .getRepository(UserEntity)
      .findOneBy({ id: createdById, organizationId: orgId });
    if (!creator || !creator.isActive) {
      throw new UnauthenticatedException('Invalid or expired access token');
    }
  }

  async create(
    orgId: string,
    projectId: string,
    taskNumber: number,
    data: NewTask,
  ): Promise<Task> {
    await this.assertCreatorUsable(orgId, data.createdById);
    const saved = await this.repository.save(
      this.repository.create({
        organizationId: orgId,
        projectId,
        number: taskNumber,
        title: data.title,
        description: data.description ?? null,
        status: 'TODO',
        priority: data.priority ?? 'MEDIUM',
        assigneeId: data.assigneeId ?? null,
        createdById: data.createdById ?? null,
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
      }),
    );
    const persisted = await this.repository.findOneByOrFail({
      id: saved.id,
      organizationId: orgId,
    });
    return toTask(persisted);
  }

  async bulkCreate(
    orgId: string,
    projectId: string,
    firstTaskNumber: number,
    items: readonly NewTask[],
  ): Promise<Task[]> {
    if (items.length === 0) return [];

    // Bulk items share one creator (the verified caller); check each
    // distinct creator id once.
    for (const createdById of new Set(items.map((item) => item.createdById))) {
      await this.assertCreatorUsable(orgId, createdById);
    }

    const entities = items.map((data, index) =>
      this.repository.create({
        organizationId: orgId,
        projectId,
        number: firstTaskNumber + index,
        title: data.title,
        description: data.description ?? null,
        status: 'TODO',
        priority: data.priority ?? 'MEDIUM',
        assigneeId: data.assigneeId ?? null,
        createdById: data.createdById ?? null,
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
      }),
    );

    // One multi-row INSERT keeps the batch atomic within the service's
    // UnitOfWork transaction. The follow-up read maps database defaults and
    // generated values back into domain objects.
    const inserted = await this.repository
      .createQueryBuilder()
      .insert()
      .into(TaskEntity)
      .values(entities)
      .execute();
    const ids = inserted.identifiers.map(
      (identifier) => identifier.id as string,
    );

    const persisted = await this.repository.find({
      where: { id: In(ids), organizationId: orgId, projectId },
      order: { number: 'ASC' },
    });
    if (persisted.length !== items.length) {
      throw new Error('Bulk task insert did not return every inserted task');
    }
    return persisted.map(toTask);
  }

  async findById(orgId: string, taskId: string): Promise<Task | null> {
    const entity = await this.repository.findOneBy({
      id: taskId,
      organizationId: orgId,
    });
    return entity ? toTask(entity) : null;
  }

  async findByProject(
    orgId: string,
    projectId: string,
    query: TaskListQuery,
  ): Promise<PaginatedResult<Task>> {
    const builder = this.repository
      .createQueryBuilder('task')
      .where('task.organizationId = :orgId', { orgId })
      .andWhere('task.projectId = :projectId', { projectId });
    if (query.status?.length)
      builder.andWhere('task.status IN (:...statuses)', {
        statuses: query.status,
      });
    if (query.priority?.length)
      builder.andWhere('task.priority IN (:...priorities)', {
        priorities: query.priority,
      });
    if (query.assigneeId !== undefined)
      builder.andWhere('task.assigneeId = :assigneeId', {
        assigneeId: query.assigneeId,
      });
    if (query.unassigned !== undefined)
      builder.andWhere(
        query.unassigned
          ? 'task.assigneeId IS NULL'
          : 'task.assigneeId IS NOT NULL',
      );
    for (const term of query.sort ?? TASK_DEFAULT_SORT) {
      const nulls =
        term.field === 'dueDate'
          ? term.direction === 'asc'
            ? 'NULLS FIRST'
            : 'NULLS LAST'
          : undefined;
      builder.addOrderBy(
        TASK_SORT_COLUMNS[term.field],
        term.direction === 'asc' ? 'ASC' : 'DESC',
        nulls,
      );
    }
    builder.addOrderBy('task.id', 'ASC');
    const [entities, total] = await builder
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();
    return { items: entities.map(toTask), total };
  }

  async findFeed(
    orgId: string,
    query: TaskFeedQuery,
  ): Promise<TaskFeedRecord[]> {
    const builder = this.repository
      .createQueryBuilder('task')
      .innerJoinAndSelect('task.project', 'project')
      .leftJoinAndSelect('task.assignee', 'assignee')
      .where('task.organizationId = :orgId', { orgId });

    if (query.projectId)
      builder.andWhere('task.projectId = :projectId', {
        projectId: query.projectId,
      });
    if (query.status?.length)
      builder.andWhere('task.status IN (:...statuses)', {
        statuses: query.status,
      });
    if (query.assigneeId)
      builder.andWhere('task.assigneeId = :assigneeId', {
        assigneeId: query.assigneeId,
      });
    if (query.cursor) {
      builder.andWhere(
        '(task.createdAt < :createdAt OR (task.createdAt = :createdAt AND task.id < :id))',
        { createdAt: query.cursor.createdAt, id: query.cursor.id },
      );
    }

    // Keep the cursor timestamp as PostgreSQL text so its six-digit fractional
    // precision is not lost when TypeORM hydrates createdAt into a JS Date.
    builder.addSelect(
      `to_char(task.createdAt AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      'cursor_created_at',
    );

    const { entities, raw } = await builder
      .orderBy('task.createdAt', 'DESC')
      .addOrderBy('task.id', 'DESC')
      .take(query.limit + 1)
      .getRawAndEntities();

    return entities.map((entity, index) => {
      const cursorCreatedAt = raw[index]?.cursor_created_at;
      if (typeof cursorCreatedAt !== 'string') {
        throw new Error(
          'PostgreSQL did not return the precise task cursor timestamp',
        );
      }

      const item: TaskFeedItem = {
        id: entity.id,
        key: `${entity.project.key}-${entity.number}`,
        title: entity.title,
        status: entity.status,
        priority: entity.priority,
        dueDate: entity.dueDate ? entity.dueDate.toISOString() : null,
        createdAt: entity.createdAt.toISOString(),
        project: {
          id: entity.project.id,
          key: entity.project.key,
          name: entity.project.name,
        },
        assignee: entity.assignee
          ? { id: entity.assignee.id, name: entity.assignee.name }
          : null,
      };

      return { item, cursor: { createdAt: cursorCreatedAt, id: entity.id } };
    });
  }

  async update(
    orgId: string,
    taskId: string,
    data: TaskPatch,
  ): Promise<Task | null> {
    const entity = await this.repository.findOneBy({
      id: taskId,
      organizationId: orgId,
    });
    if (!entity) return null;
    if (data.title !== undefined) entity.title = data.title;
    if (data.description !== undefined) entity.description = data.description;
    if (data.status !== undefined) entity.status = data.status;
    if (data.priority !== undefined) entity.priority = data.priority;
    if (data.assigneeId !== undefined) entity.assigneeId = data.assigneeId;
    if (data.dueDate !== undefined)
      entity.dueDate = data.dueDate ? new Date(data.dueDate) : null;
    await this.repository.save(entity);
    const persisted = await this.repository.findOneByOrFail({
      id: taskId,
      organizationId: orgId,
    });
    return toTask(persisted);
  }

  async delete(orgId: string, taskId: string): Promise<boolean> {
    const result = await this.repository.delete({
      id: taskId,
      organizationId: orgId,
    });
    return (result.affected ?? 0) > 0;
  }

  async deleteByProject(orgId: string, projectId: string): Promise<void> {
    await this.repository.delete({ organizationId: orgId, projectId });
  }

  /**
   * One aggregate query over the project's tasks. `COUNT(*) FILTER
   * (WHERE ...)` keeps every per-status count in a single scan scoped
   * by organisation and project; the casts make PostgreSQL return
   * plain integers instead of int8 strings. With no matching rows the
   * aggregate still returns one row of zeros.
   */
  async getProjectStatistics(
    orgId: string,
    projectId: string,
  ): Promise<ProjectStatistics> {
    const row = await this.repository
      .createQueryBuilder('task')
      .select('CAST(COUNT(*) AS int)', 'totalTasks')
      .addSelect(
        'CAST(COUNT(*) FILTER (WHERE task.status = :todoStatus) AS int)',
        'todo',
      )
      .addSelect(
        'CAST(COUNT(*) FILTER (WHERE task.status = :inProgressStatus) AS int)',
        'inProgress',
      )
      .addSelect(
        'CAST(COUNT(*) FILTER (WHERE task.status = :inReviewStatus) AS int)',
        'inReview',
      )
      .addSelect(
        'CAST(COUNT(*) FILTER (WHERE task.status = :doneStatus) AS int)',
        'done',
      )
      .where('task.organizationId = :orgId', { orgId })
      .andWhere('task.projectId = :projectId', { projectId })
      .setParameters({
        todoStatus: TASK_STATUSES.TODO,
        inProgressStatus: TASK_STATUSES.IN_PROGRESS,
        inReviewStatus: TASK_STATUSES.IN_REVIEW,
        doneStatus: TASK_STATUSES.DONE,
      })
      .getRawOne<ProjectStatistics>();

    if (!row) {
      throw new Error('Project statistics aggregate returned no row');
    }

    return {
      totalTasks: Number(row.totalTasks),
      todo: Number(row.todo),
      inProgress: Number(row.inProgress),
      inReview: Number(row.inReview),
      done: Number(row.done),
    };
  }
}
