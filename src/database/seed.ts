import { pathToFileURL } from 'node:url';
import type { DataSource } from 'typeorm';

const ORGANIZATIONS = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Acme Studio',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Globex Labs',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
] as const;

const USERS = [
  {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    organizationId: ORGANIZATIONS[0].id,
    email: 'alice@example.com',
    name: 'Alice Anderson',
    createdAt: '2026-01-01T01:00:00.000Z',
    updatedAt: '2026-01-01T01:00:00.000Z',
  },
  {
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    organizationId: ORGANIZATIONS[0].id,
    email: 'bob@example.com',
    name: 'Bob Brown',
    createdAt: '2026-01-01T01:00:00.000Z',
    updatedAt: '2026-01-01T01:00:00.000Z',
  },
  {
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    organizationId: ORGANIZATIONS[1].id,
    email: 'carol@example.com',
    name: 'Carol Clark',
    createdAt: '2026-01-01T01:00:00.000Z',
    updatedAt: '2026-01-01T01:00:00.000Z',
  },
] as const;

const PROJECTS = [
  {
    id: '33333333-3333-4333-8333-333333333333',
    organizationId: ORGANIZATIONS[0].id,
    key: 'WEB',
    name: 'Public Website',
    description: 'Marketing pages and content workflows.',
    status: 'ACTIVE',
    nextTaskNumber: 3,
    createdAt: '2026-01-01T02:00:00.000Z',
    updatedAt: '2026-01-05T02:00:00.000Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    organizationId: ORGANIZATIONS[0].id,
    key: 'API',
    name: 'Partner API',
    description: 'Public integration endpoints.',
    status: 'ACTIVE',
    nextTaskNumber: 2,
    createdAt: '2026-01-02T02:00:00.000Z',
    updatedAt: '2026-01-05T02:00:00.000Z',
  },
  {
    id: '55555555-5555-4555-8555-555555555555',
    organizationId: ORGANIZATIONS[1].id,
    key: 'WEB',
    name: 'Customer Portal',
    description: 'Tenant-branded customer experience.',
    status: 'ACTIVE',
    nextTaskNumber: 2,
    createdAt: '2026-01-03T02:00:00.000Z',
    updatedAt: '2026-01-05T02:00:00.000Z',
  },
] as const;

const TASKS = [
  {
    id: '66666666-6666-4666-8666-666666666666',
    organizationId: ORGANIZATIONS[0].id,
    projectId: PROJECTS[0].id,
    number: 1,
    title: 'Define information architecture',
    description: 'Agree on the top-level navigation and page hierarchy.',
    status: 'DONE',
    priority: 'HIGH',
    assigneeId: USERS[0].id,
    dueDate: '2026-01-10T00:00:00.000Z',
    createdAt: '2026-01-01T03:00:00.000Z',
    updatedAt: '2026-01-04T03:00:00.000Z',
  },
  {
    id: '77777777-7777-4777-8777-777777777777',
    organizationId: ORGANIZATIONS[0].id,
    projectId: PROJECTS[0].id,
    number: 2,
    title: 'Build landing page',
    description: 'Implement the approved hero and pricing sections.',
    status: 'IN_PROGRESS',
    priority: 'MEDIUM',
    assigneeId: USERS[1].id,
    dueDate: '2026-01-15T00:00:00.000Z',
    createdAt: '2026-01-02T03:00:00.000Z',
    updatedAt: '2026-01-05T03:00:00.000Z',
  },
  {
    id: '88888888-8888-4888-8888-888888888888',
    organizationId: ORGANIZATIONS[0].id,
    projectId: PROJECTS[1].id,
    number: 1,
    title: 'Design REST contract',
    description: 'Document request and response shapes for partners.',
    status: 'DONE',
    priority: 'URGENT',
    assigneeId: USERS[0].id,
    dueDate: '2026-01-08T00:00:00.000Z',
    createdAt: '2026-01-02T04:00:00.000Z',
    updatedAt: '2026-01-04T04:00:00.000Z',
  },
  {
    id: '99999999-9999-4999-8999-999999999999',
    organizationId: ORGANIZATIONS[1].id,
    projectId: PROJECTS[2].id,
    number: 1,
    title: 'Set up tenant branding',
    description: 'Apply the customer logo and color palette.',
    status: 'TODO',
    priority: 'LOW',
    assigneeId: USERS[2].id,
    dueDate: '2026-01-20T00:00:00.000Z',
    createdAt: '2026-01-03T04:00:00.000Z',
    updatedAt: '2026-01-03T04:00:00.000Z',
  },
] as const;

export async function seedDatabase(dataSource: DataSource): Promise<void> {
  await dataSource.transaction(async (manager) => {
    for (const organization of ORGANIZATIONS) {
      await manager.query(
        `INSERT INTO organizations (id, name, created_at, updated_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           created_at = EXCLUDED.created_at,
           updated_at = EXCLUDED.updated_at`,
        [
          organization.id,
          organization.name,
          organization.createdAt,
          organization.updatedAt,
        ],
      );
    }

    for (const user of USERS) {
      await manager.query(
        `INSERT INTO users (id, organization_id, email, name, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO UPDATE SET
           organization_id = EXCLUDED.organization_id,
           email = EXCLUDED.email,
           name = EXCLUDED.name,
           created_at = EXCLUDED.created_at,
           updated_at = EXCLUDED.updated_at`,
        [
          user.id,
          user.organizationId,
          user.email,
          user.name,
          user.createdAt,
          user.updatedAt,
        ],
      );
    }

    for (const project of PROJECTS) {
      await manager.query(
        `INSERT INTO projects (
           id, organization_id, "key", name, description, status,
           next_task_number, created_at, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO UPDATE SET
           organization_id = EXCLUDED.organization_id,
           "key" = EXCLUDED."key",
           name = EXCLUDED.name,
           description = EXCLUDED.description,
           status = EXCLUDED.status,
           next_task_number = EXCLUDED.next_task_number,
           created_at = EXCLUDED.created_at,
           updated_at = EXCLUDED.updated_at`,
        [
          project.id,
          project.organizationId,
          project.key,
          project.name,
          project.description,
          project.status,
          project.nextTaskNumber,
          project.createdAt,
          project.updatedAt,
        ],
      );
    }

    for (const task of TASKS) {
      await manager.query(
        `INSERT INTO tasks (
           id, organization_id, project_id, number, title, description,
           status, priority, assignee_id, due_date, created_at, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (id) DO UPDATE SET
           organization_id = EXCLUDED.organization_id,
           project_id = EXCLUDED.project_id,
           number = EXCLUDED.number,
           title = EXCLUDED.title,
           description = EXCLUDED.description,
           status = EXCLUDED.status,
           priority = EXCLUDED.priority,
           assignee_id = EXCLUDED.assignee_id,
           due_date = EXCLUDED.due_date,
           created_at = EXCLUDED.created_at,
           updated_at = EXCLUDED.updated_at`,
        [
          task.id,
          task.organizationId,
          task.projectId,
          task.number,
          task.title,
          task.description,
          task.status,
          task.priority,
          task.assigneeId,
          task.dueDate,
          task.createdAt,
          task.updatedAt,
        ],
      );
    }
  });
}

async function runSeed(): Promise<void> {
  const { AppDataSource } = await import('./data-source.js');

  await AppDataSource.initialize();

  try {
    await seedDatabase(AppDataSource);
    process.stdout.write('Seed data applied.\n');
  } finally {
    await AppDataSource.destroy();
  }
}

const invokedPath = process.argv[1];

if (invokedPath && import.meta.url === pathToFileURL(invokedPath).href) {
  runSeed().catch((error: unknown) => {
    const message =
      error instanceof Error ? (error.stack ?? error.message) : String(error);
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  });
}
