import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Job } from 'bullmq';

import { PostgresProjectsRepository } from '../src/projects/repositories/projects.repository.postgres.js';
import { PostgresTasksRepository } from '../src/tasks/Repositories/tasks.repository.postgres.js';
import { PostgresUsersRepository } from '../src/users/repositories/users.repository.postgres.js';
import { FakeEmailSender } from '../src/notifications/email-sender.js';
import { NotificationsProcessor } from '../src/notifications/notifications.processor.js';
import type { TaskAssignedJobPayload } from '../src/notifications/notifications.types.js';
import { taskAssignedIdempotencyKey } from '../src/notifications/notifications.types.js';
import { PostgresNotificationLogsRepository } from '../src/notifications/repositories/notification-logs.repository.postgres.js';
import { NotificationClaimConflictError } from '../src/notifications/repositories/notification-logs.repository.js';
import {
  createFakePinoLogger,
  asPinoLogger,
} from './support/fake-pino-logger.js';
import {
  createMigratedTestDataSource,
  insertOrganization,
  insertUser,
  truncateAllTables,
} from './support/repository-test-database.js';
import { assertSafeTestDatabaseUrl } from './support/safe-test-database.js';

const databaseTestUrl = process.env.DATABASE_TEST_URL;
const safeTestDatabase = databaseTestUrl
  ? assertSafeTestDatabaseUrl(databaseTestUrl)
  : undefined;

// Opt-in: truncates tables in a dedicated test database. Run serially:
//
//   docker compose up -d postgres
//   $env:DATABASE_TEST_URL='postgresql://taskflow:taskflow@localhost:5433/taskflow_test'
//   npm test -- --no-file-parallelism test/notification-logs.integration.spec.ts
describe.skipIf(!safeTestDatabase)(
  'notification idempotency (PostgreSQL integration)',
  () => {
    let dataSource: DataSource;
    let orgId: string;
    let taskId: string;
    let assigneeId: string;
    let payload: TaskAssignedJobPayload;

    function makeProcessor(
      emailSender: FakeEmailSender,
      logsRepository: PostgresNotificationLogsRepository,
    ): NotificationsProcessor {
      return new NotificationsProcessor(
        new PostgresTasksRepository(dataSource),
        new PostgresUsersRepository(dataSource),
        logsRepository,
        emailSender,
        asPinoLogger(createFakePinoLogger()),
      );
    }

    function jobOf(data: TaskAssignedJobPayload) {
      return { id: 'job-1', data } as unknown as Job<TaskAssignedJobPayload>;
    }

    beforeAll(async () => {
      dataSource = await createMigratedTestDataSource(
        safeTestDatabase?.url as string,
      );
    });

    afterAll(async () => {
      if (dataSource?.isInitialized) {
        await dataSource.destroy();
      }
    });

    beforeEach(async () => {
      await truncateAllTables(dataSource);
      orgId = await insertOrganization(dataSource, 'Organization A');
      assigneeId = await insertUser(dataSource, orgId, 'Assignee');
      const projects = new PostgresProjectsRepository(dataSource);
      const project = await projects.create(orgId, {
        key: 'PA',
        name: 'Project A',
      });
      const tasks = new PostgresTasksRepository(dataSource);
      const created = await tasks.create(orgId, project.id, 1, {
        title: 'Assigned work',
        assigneeId,
      });
      taskId = created.id;
      payload = {
        orgId,
        taskId,
        assigneeId,
        assignedById: assigneeId,
        requestId: 'req-integration',
        occurredAt: '2026-12-29T00:00:00.000Z',
      };
    });

    it('persists sent state across repository instances (restart-safe idempotency)', async () => {
      const key = taskAssignedIdempotencyKey(payload);
      const sender1 = new FakeEmailSender();
      const processor1 = makeProcessor(
        sender1,
        new PostgresNotificationLogsRepository(dataSource),
      );

      await processor1.handle(jobOf(payload));
      expect(sender1.sent).toHaveLength(1);

      // A "restarted" worker (fresh repository + sender instances over
      // the same database) must not deliver twice.
      const sender2 = new FakeEmailSender();
      const processor2 = makeProcessor(
        sender2,
        new PostgresNotificationLogsRepository(dataSource),
      );
      await processor2.handle(jobOf(payload));

      expect(sender2.attempts).toHaveLength(0);
      const log = await new PostgresNotificationLogsRepository(
        dataSource,
      ).findByIdempotencyKey(orgId, key);
      expect(log?.status).toBe('sent');
    });

    it('delivers exactly once under concurrent duplicate processing', async () => {
      const sender = new FakeEmailSender();
      const processorA = makeProcessor(
        sender,
        new PostgresNotificationLogsRepository(dataSource),
      );
      const processorB = makeProcessor(
        sender,
        new PostgresNotificationLogsRepository(dataSource),
      );

      const results = await Promise.allSettled([
        processorA.handle(jobOf(payload)),
        processorB.handle(jobOf(payload)),
      ]);

      expect(sender.sent).toHaveLength(1);
      for (const result of results) {
        if (result.status === 'rejected') {
          expect(result.reason).toBeInstanceOf(NotificationClaimConflictError);
        }
      }
    });

    it('retries after a failed send without marking sent prematurely', async () => {
      const key = taskAssignedIdempotencyKey(payload);
      const sender = new FakeEmailSender();
      sender.failuresRemaining = 1;
      const logs = new PostgresNotificationLogsRepository(dataSource);
      const processor = makeProcessor(sender, logs);

      await expect(processor.handle(jobOf(payload))).rejects.toThrow();
      expect((await logs.findByIdempotencyKey(orgId, key))?.status).toBe(
        'failed',
      );

      await processor.handle(jobOf(payload));

      expect(sender.sent).toHaveLength(1);
      expect((await logs.findByIdempotencyKey(orgId, key))?.status).toBe(
        'sent',
      );
    });

    it('reclaims a stale processing row left by a crashed worker', async () => {
      const key = taskAssignedIdempotencyKey(payload);
      const logs = new PostgresNotificationLogsRepository(dataSource);
      const claim = await logs.claimDelivery({
        orgId,
        taskId,
        recipientUserId: assigneeId,
        idempotencyKey: key,
      });
      expect(claim.outcome).toBe('claimed');

      // Simulate a worker that died mid-delivery 60 seconds ago.
      await dataSource.query(
        `UPDATE notification_logs SET updated_at = now() - interval '60 seconds'
         WHERE organization_id = $1 AND idempotency_key = $2`,
        [orgId, key],
      );

      const sender = new FakeEmailSender();
      const processor = makeProcessor(sender, logs);
      await processor.handle(jobOf(payload));

      expect(sender.sent).toHaveLength(1);
      expect((await logs.findByIdempotencyKey(orgId, key))?.status).toBe(
        'sent',
      );
    });

    it('keeps idempotency keys tenant-scoped', async () => {
      const key = taskAssignedIdempotencyKey(payload);
      const logs = new PostgresNotificationLogsRepository(dataSource);
      await logs.claimDelivery({
        orgId,
        taskId,
        recipientUserId: assigneeId,
        idempotencyKey: key,
      });

      const otherOrgId = await insertOrganization(dataSource, 'Organization B');
      expect(await logs.findByIdempotencyKey(otherOrgId, key)).toBeNull();
    });
  },
);
