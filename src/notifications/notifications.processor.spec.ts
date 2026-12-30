import { describe, expect, it } from 'vitest';
import { UnrecoverableError } from 'bullmq';
import type { Job } from 'bullmq';

import { TasksRepository } from '../tasks/Repositories/tasks.repository.js';
import { UsersRepository } from '../users/repositories/users.repository.js';
import type { Task } from '../tasks/tasks.types.js';
import type { UserRecord } from '../users/users.types.js';
import { UserRole } from '../users/user-role.enum.js';
import {
  asPinoLogger,
  createFakePinoLogger,
} from '../../test/support/fake-pino-logger.js';
import { FakeEmailSender } from './email-sender.js';
import { NotificationsProcessor } from './notifications.processor.js';
import type { TaskAssignedJobPayload } from './notifications.types.js';
import { taskAssignedIdempotencyKey } from './notifications.types.js';
import { InMemoryNotificationLogsRepository } from './repositories/notification-logs.repository.memory.js';
import { NotificationClaimConflictError } from './repositories/notification-logs.repository.js';

const orgId = '11111111-1111-4111-8111-111111111111';
const otherOrgId = '22222222-2222-4222-8222-222222222222';
const taskId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const assigneeId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

const payload: TaskAssignedJobPayload = {
  orgId,
  taskId,
  assigneeId,
  assignedById: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  requestId: 'req-1',
  occurredAt: '2026-12-29T00:00:00.000Z',
};

const task: Task = {
  id: taskId,
  projectId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  number: 7,
  title: 'Ship the thing',
  description: null,
  status: 'TODO',
  priority: 'HIGH',
  assigneeId,
  createdById: payload.assignedById,
  dueDate: null,
  createdAt: '2026-12-29T00:00:00.000Z',
  updatedAt: '2026-12-29T00:00:00.000Z',
  organizationId: orgId,
};

const recipient: UserRecord = {
  id: assigneeId,
  organizationId: orgId,
  email: 'assignee@example.com',
  name: 'Assignee',
  role: UserRole.MEMBER,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function jobOf(data: unknown) {
  return { id: 'job-1', data } as unknown as Job<TaskAssignedJobPayload>;
}

function setup(
  options: {
    task?: Task | null;
    user?: UserRecord | null;
  } = {},
) {
  const foundTask = options.task === undefined ? task : options.task;
  const foundUser = options.user === undefined ? recipient : options.user;
  const tasksRepository = {
    findById: async (org: string, id: string) =>
      foundTask && foundTask.organizationId === org && foundTask.id === id
        ? foundTask
        : null,
  };
  const usersRepository = {
    findById: async (org: string, id: string) =>
      foundUser && foundUser.organizationId === org && foundUser.id === id
        ? foundUser
        : null,
  };
  const notificationLogs = new InMemoryNotificationLogsRepository();
  const emailSender = new FakeEmailSender();
  const processor = new NotificationsProcessor(
    tasksRepository as unknown as TasksRepository,
    usersRepository as unknown as UsersRepository,
    notificationLogs,
    emailSender,
    asPinoLogger(createFakePinoLogger()),
  );
  return { processor, notificationLogs, emailSender };
}

describe('NotificationsProcessor.handle', () => {
  it('delivers once via the email sender and records sent state', async () => {
    const { processor, notificationLogs, emailSender } = setup();

    await processor.handle(jobOf(payload));

    expect(emailSender.sent).toHaveLength(1);
    expect(emailSender.sent[0]).toEqual(
      expect.objectContaining({
        to: 'assignee@example.com',
        subject: 'Task assigned: Ship the thing',
        idempotencyKey: taskAssignedIdempotencyKey(payload),
      }),
    );
    const log = await notificationLogs.findByIdempotencyKey(
      orgId,
      taskAssignedIdempotencyKey(payload),
    );
    expect(log?.status).toBe('sent');
    expect(log?.sentAt).not.toBeNull();
  });

  it('suppresses duplicate processing of the same logical notification', async () => {
    const { processor, emailSender } = setup();

    await processor.handle(jobOf(payload));
    await processor.handle(jobOf(payload));

    expect(emailSender.sent).toHaveLength(1);
    expect(emailSender.attempts).toHaveLength(1);
  });

  it('delivers only once under concurrent duplicate processing', async () => {
    const { processor, emailSender } = setup();

    const results = await Promise.allSettled([
      processor.handle(jobOf(payload)),
      processor.handle(jobOf(payload)),
    ]);

    // Exactly one caller wins the claim and sends; the other either
    // observes already-sent or loses the claim and is retryable.
    expect(emailSender.sent).toHaveLength(1);
    const rejected = results.filter((r) => r.status === 'rejected');
    for (const result of rejected) {
      expect(result.status).toBe('rejected');
      if (result.status === 'rejected') {
        expect(result.reason).toBeInstanceOf(NotificationClaimConflictError);
      }
    }
  });

  it('marks failed on send error and succeeds on the retry (no false sent state)', async () => {
    const { processor, notificationLogs, emailSender } = setup();
    emailSender.failuresRemaining = 1;
    const key = taskAssignedIdempotencyKey(payload);

    await expect(processor.handle(jobOf(payload))).rejects.toThrow(
      'simulated delivery failure',
    );
    expect(
      (await notificationLogs.findByIdempotencyKey(orgId, key))?.status,
    ).toBe('failed');
    expect(emailSender.sent).toHaveLength(0);

    await processor.handle(jobOf(payload));

    expect(emailSender.sent).toHaveLength(1);
    expect(
      (await notificationLogs.findByIdempotencyKey(orgId, key))?.status,
    ).toBe('sent');
  });

  it('suppresses the notification when the task was reassigned since enqueue', async () => {
    const otherAssignee = '99999999-9999-4999-8999-999999999999';
    const { processor, notificationLogs, emailSender } = setup({
      task: { ...task, assigneeId: otherAssignee },
    });

    await expect(processor.handle(jobOf(payload))).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    expect(emailSender.attempts).toHaveLength(0);
    expect(
      await notificationLogs.findByIdempotencyKey(
        orgId,
        taskAssignedIdempotencyKey(payload),
      ),
    ).toBeNull();
  });

  it('strips CR/LF from the task title used in the email', async () => {
    const { processor, emailSender } = setup({
      task: { ...task, title: 'Bad\r\nInjected: yes' },
    });

    await processor.handle(jobOf(payload));

    expect(emailSender.sent[0]?.subject).toBe(
      'Task assigned: Bad Injected: yes',
    );
    expect(emailSender.sent[0]?.subject).not.toMatch(/[\r\n]/);
  });

  it('treats a missing task as unrecoverable and sends nothing', async () => {
    const { processor, notificationLogs, emailSender } = setup({
      task: null,
    });

    await expect(processor.handle(jobOf(payload))).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    expect(emailSender.attempts).toHaveLength(0);
    expect(
      await notificationLogs.findByIdempotencyKey(
        orgId,
        taskAssignedIdempotencyKey(payload),
      ),
    ).toBeNull();
  });

  it('does not leak across tenants: a foreign-org payload finds no task', async () => {
    const { processor, emailSender } = setup();

    await expect(
      processor.handle(jobOf({ ...payload, orgId: otherOrgId })),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(emailSender.attempts).toHaveLength(0);
  });

  it('treats a missing or inactive recipient as unrecoverable', async () => {
    const missing = setup({ user: null });
    await expect(
      missing.processor.handle(jobOf(payload)),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(missing.emailSender.attempts).toHaveLength(0);

    const inactive = setup({ user: { ...recipient, isActive: false } });
    await expect(
      inactive.processor.handle(jobOf(payload)),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(inactive.emailSender.attempts).toHaveLength(0);
  });

  it.each([
    ['null payload', null],
    ['missing fields', { orgId }],
    ['bad occurredAt', { ...payload, occurredAt: 'not-a-date' }],
    ['empty taskId', { ...payload, taskId: '' }],
  ])('rejects malformed payloads as unrecoverable: %s', async (_name, data) => {
    const { processor, emailSender } = setup();

    await expect(processor.handle(jobOf(data))).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    expect(emailSender.attempts).toHaveLength(0);
  });
});
