import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { AppModule } from '../src/app.module.js';
import { AccessTokenService } from '../src/auth/access-token.service.js';
import { UserRole } from '../src/users/user-role.enum.js';
import { UnitOfWork } from '../src/database/unit-of-work.js';
import { ProjectsRepository } from '../src/projects/repositories/projects.repository.js';
import { InMemoryProjectsRepository } from '../src/projects/repositories/projects.repository.memory.js';
import { TasksRepository } from '../src/tasks/Repositories/tasks.repository.js';
import { InMemoryTasksRepository } from '../src/tasks/Repositories/tasks.repository.memory.js';
import { UsersRepository } from '../src/users/repositories/users.repository.js';
import { InMemoryUsersRepository } from '../src/users/repositories/users.repository.memory.js';
import { CACHE_REDIS_CLIENT } from '../src/redis/redis.constants.js';
import {
  NOTIFICATIONS_QUEUE,
  NOTIFICATIONS_WORKER,
} from '../src/notifications/notifications.constants.js';
import { NotificationLogsRepository } from '../src/notifications/repositories/notification-logs.repository.js';
import { InMemoryNotificationLogsRepository } from '../src/notifications/repositories/notification-logs.repository.memory.js';
import { InMemoryUnitOfWork } from './support/in-memory-unit-of-work.js';
import { FakeCacheRedisClient } from './support/fake-cache-redis.js';
import { FakeNotificationsQueue } from './support/fake-notifications-queue.js';
import { testDataSource } from './test-data-source.js';

/**
 * Fast API tests use the in-memory repository implementations. The production
 * modules bind PostgreSQL repositories, so both the DataSource and repository
 * tokens are replaced here to keep these tests independent of a live database.
 */
export interface TestAuthorizationOptions {
  organizationId?: string;
  role?: UserRole;
  userId?: string;
}

/**
 * Issues a real access token (same HMAC verification the JwtAuthGuard runs).
 * Tenant and role now come from the token claims, so tests that used to set
 * an X-Org-Id header pass { organizationId } here instead. The default
 * identity is an ADMIN in the conventional test organization, matching what
 * the pre-RBAC suites assumed.
 */
export function issueTestAuthorization(
  app: INestApplication,
  options: TestAuthorizationOptions = {},
): string {
  const { accessToken } = app.get(AccessTokenService).issue({
    id: options.userId ?? '22222222-2222-4222-8222-222222222222',
    organizationId:
      options.organizationId ?? '11111111-1111-4111-8111-111111111111',
    role: options.role ?? UserRole.ADMIN,
  });
  return `Bearer ${accessToken}`;
}

/**
 * Seeds a user directly in the in-memory users repository. Phase 5
 * enforces "assignee must belong to the caller's organization", so
 * tests that assign tasks now need a real user row with the id they
 * use as assigneeId.
 */
export function seedTestUser(
  app: INestApplication,
  user: {
    id: string;
    organizationId: string;
    email?: string;
    role?: UserRole;
  },
): void {
  const repository = app.get(UsersRepository) as InMemoryUsersRepository;
  const now = new Date().toISOString();
  repository.seedUser({
    id: user.id,
    organizationId: user.organizationId,
    email: user.email ?? `${user.id}@example.com`,
    name: 'Seeded User',
    role: user.role ?? UserRole.MEMBER,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });
}

export function createTestModuleBuilder() {
  // The unit of work and both repository tokens must point at the same
  // in-memory instances so a transaction callback sees the same data as the
  // services. Nest would otherwise instantiate the test unit of work inside
  // UnitOfWorkModule, where the feature repository providers are not visible.
  const projects = new InMemoryProjectsRepository();
  const tasks = new InMemoryTasksRepository(projects);
  const users = new InMemoryUsersRepository();
  const unitOfWork = new InMemoryUnitOfWork(projects, tasks, users);

  // The cache Redis client is replaced with an in-memory fake so fast
  // suites exercise real CacheService behaviour (hit/miss, TTL
  // recording) without a Redis server. The queue client stays lazy
  // and unused in these suites.
  const cacheRedis = new FakeCacheRedisClient();
  // The BullMQ queue is replaced too: constructing a real Queue would
  // start connecting to Redis during module init, which fast suites
  // must never depend on. Producer calls are recorded on the fake.
  const notificationsQueue = new FakeNotificationsQueue();
  // The real worker (and its blocking Redis connection) is never
  // constructed in fast suites; the lifecycle only needs on/close.
  const notificationsWorker = {
    on: () => notificationsWorker,
    close: async () => undefined,
  };
  const notificationLogs = new InMemoryNotificationLogsRepository();

  return Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(CACHE_REDIS_CLIENT)
    .useValue(cacheRedis)
    .overrideProvider(NOTIFICATIONS_QUEUE)
    .useValue(notificationsQueue)
    .overrideProvider(NOTIFICATIONS_WORKER)
    .useValue(notificationsWorker)
    .overrideProvider(NotificationLogsRepository)
    .useValue(notificationLogs)
    .overrideProvider(DataSource)
    .useValue(testDataSource)
    .overrideProvider(ProjectsRepository)
    .useValue(projects)
    .overrideProvider(TasksRepository)
    .useValue(tasks)
    .overrideProvider(UsersRepository)
    .useValue(users)
    .overrideProvider(UnitOfWork)
    .useValue(unitOfWork);
}
