import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import { DomainEvents } from '../events/domain-events.constants.js';
import type {
  ProjectArchivedEvent,
  ProjectDeletedEvent,
  TaskCreatedEvent,
  TaskDeletedEvent,
  TaskUpdatedEvent,
} from '../events/domain-events.types.js';
import { CacheKeys } from './cache-keys.js';
import { CacheService } from './cache.service.js';

/**
 * Invalidates cached project statistics when domain events say the
 * underlying counts may have changed. This listener is the only
 * consumer that deletes statistics keys (curriculum C6.1: services
 * publish events; only the cache boundary translates them into
 * Redis deletions, and keys stay tenant-scoped via `CacheKeys`).
 *
 * A failure here must never fail the already-committed HTTP
 * operation that produced the event, so every handler swallows
 * cache errors after logging them with the event name and ids
 * (never payloads, secrets, or connection details).
 */
@Injectable()
export class CacheInvalidationListener {
  constructor(
    private readonly cacheService: CacheService,
    @InjectPinoLogger(CacheInvalidationListener.name)
    private readonly logger: PinoLogger,
  ) {}

  @OnEvent(DomainEvents.TASK_CREATED)
  async onTaskCreated(event: TaskCreatedEvent): Promise<void> {
    await this.invalidateStatistics(DomainEvents.TASK_CREATED, event);
  }

  @OnEvent(DomainEvents.TASK_UPDATED)
  async onTaskUpdated(event: TaskUpdatedEvent): Promise<void> {
    // Only a status change moves the per-status counts; other field
    // updates (title, priority, assignee, due date) leave the cached
    // statistics valid.
    if (!event.changes.status) {
      return;
    }
    await this.invalidateStatistics(DomainEvents.TASK_UPDATED, event);
  }

  @OnEvent(DomainEvents.TASK_DELETED)
  async onTaskDeleted(event: TaskDeletedEvent): Promise<void> {
    await this.invalidateStatistics(DomainEvents.TASK_DELETED, event);
  }

  @OnEvent(DomainEvents.PROJECT_ARCHIVED)
  async onProjectArchived(event: ProjectArchivedEvent): Promise<void> {
    await this.invalidateStatistics(DomainEvents.PROJECT_ARCHIVED, event);
  }

  @OnEvent(DomainEvents.PROJECT_DELETED)
  async onProjectDeleted(event: ProjectDeletedEvent): Promise<void> {
    await this.invalidateStatistics(DomainEvents.PROJECT_DELETED, event);
  }

  private async invalidateStatistics(
    eventName: string,
    event: { orgId: string; projectId: string },
  ): Promise<void> {
    try {
      await this.cacheService.del(
        CacheKeys.projectStatistics(event.orgId, event.projectId),
      );
    } catch (error) {
      this.logger.warn(
        {
          event: eventName,
          orgId: event.orgId,
          projectId: event.projectId,
          errorName: error instanceof Error ? error.name : 'UnknownError',
          errorMessage: error instanceof Error ? error.message : undefined,
        },
        'project statistics cache invalidation failed',
      );
    }
  }
}
