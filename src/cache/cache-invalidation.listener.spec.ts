import { describe, expect, it, vi } from 'vitest';

import type {
  ProjectArchivedEvent,
  ProjectDeletedEvent,
  TaskCreatedEvent,
  TaskDeletedEvent,
  TaskUpdatedEvent,
} from '../events/domain-events.types.js';
import { CacheKeys } from './cache-keys.js';
import { CacheInvalidationListener } from './cache-invalidation.listener.js';
import type { CacheService } from './cache.service.js';
import {
  asPinoLogger,
  createFakePinoLogger,
} from '../../test/support/fake-pino-logger.js';

const orgId = '11111111-1111-4111-8111-111111111111';
const otherOrgId = '22222222-2222-4222-8222-222222222222';
const projectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const base = {
  orgId,
  requestId: 'req-1',
  occurredAt: '2026-12-24T00:00:00.000Z',
} as const;

function setup() {
  const cacheService = { del: vi.fn().mockResolvedValue(undefined) };
  const logger = createFakePinoLogger();
  const listener = new CacheInvalidationListener(
    cacheService as unknown as CacheService,
    asPinoLogger(logger),
  );
  return { listener, cacheService, logger };
}

describe('CacheInvalidationListener', () => {
  it('invalidates the tenant-scoped statistics key on task creation', async () => {
    const { listener, cacheService } = setup();
    const event: TaskCreatedEvent = {
      ...base,
      taskId: 'task-1',
      projectId,
      createdById: 'user-1',
    };

    await listener.onTaskCreated(event);

    expect(cacheService.del).toHaveBeenCalledWith(
      CacheKeys.projectStatistics(orgId, projectId),
    );
  });

  it('invalidates on a status-changing update', async () => {
    const { listener, cacheService } = setup();
    const event: TaskUpdatedEvent = {
      ...base,
      taskId: 'task-1',
      projectId,
      changes: { status: { from: 'TODO', to: 'IN_PROGRESS' } },
    };

    await listener.onTaskUpdated(event);

    expect(cacheService.del).toHaveBeenCalledWith(
      CacheKeys.projectStatistics(orgId, projectId),
    );
  });

  it('does not invalidate on updates that cannot affect the counts', async () => {
    const { listener, cacheService } = setup();
    const event: TaskUpdatedEvent = {
      ...base,
      taskId: 'task-1',
      projectId,
      changes: { priority: { from: 'LOW', to: 'HIGH' } },
    };

    await listener.onTaskUpdated(event);

    expect(cacheService.del).not.toHaveBeenCalled();
  });

  it('invalidates on task deletion', async () => {
    const { listener, cacheService } = setup();
    const event: TaskDeletedEvent = {
      ...base,
      taskId: 'task-1',
      projectId,
    };

    await listener.onTaskDeleted(event);

    expect(cacheService.del).toHaveBeenCalledWith(
      CacheKeys.projectStatistics(orgId, projectId),
    );
  });

  it('invalidates on project archival and deletion under that tenant key', async () => {
    const { listener, cacheService } = setup();
    const archived: ProjectArchivedEvent = { ...base, projectId };
    const deleted: ProjectDeletedEvent = {
      ...base,
      orgId: otherOrgId,
      projectId,
    };

    await listener.onProjectArchived(archived);
    await listener.onProjectDeleted(deleted);

    expect(cacheService.del).toHaveBeenNthCalledWith(
      1,
      CacheKeys.projectStatistics(orgId, projectId),
    );
    expect(cacheService.del).toHaveBeenNthCalledWith(
      2,
      CacheKeys.projectStatistics(otherOrgId, projectId),
    );
    // Tenant keys never collide across organisations.
    expect(CacheKeys.projectStatistics(orgId, projectId)).not.toBe(
      CacheKeys.projectStatistics(otherOrgId, projectId),
    );
  });

  it('logs and swallows cache failures so the originating operation cannot fail', async () => {
    const { listener, cacheService, logger } = setup();
    cacheService.del.mockRejectedValue(new Error('Connection is closed'));
    const event: TaskCreatedEvent = {
      ...base,
      taskId: 'task-1',
      projectId,
      createdById: 'user-1',
    };

    await expect(listener.onTaskCreated(event)).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'task.created',
        orgId,
        projectId,
      }),
      'project statistics cache invalidation failed',
    );
  });
});
