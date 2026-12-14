import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import type { DataSource, EntityManager } from 'typeorm';

const ORGANIZATION_COUNT = 5;
const USERS_PER_ORGANIZATION = 10;
const PROJECTS_PER_ORGANIZATION = 4;
const TASKS_PER_PROJECT = 5_000;
const TASK_BATCH_SIZE = 500;

const STATUSES = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'] as const;
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;

function deterministicUuid(value: string): string {
  const hex = createHash('sha256')
    .update(value)
    .digest('hex')
    .slice(0, 32)
    .split('');
  hex[12] = '4';
  hex[16] = ((Number.parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  const raw = hex.join('');
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}-${raw.slice(20)}`;
}

function placeholders(rowCount: number, columnCount: number): string {
  return Array.from({ length: rowCount }, (_, row) => {
    const values = Array.from(
      { length: columnCount },
      (_, column) => `$${row * columnCount + column + 1}`,
    );
    return `(${values.join(', ')})`;
  }).join(', ');
}

async function insertBatch(
  manager: EntityManager,
  rows: readonly unknown[][],
): Promise<void> {
  if (rows.length === 0) return;
  const columns = 12;
  const values = rows.flat();
  await manager.query(
    `INSERT INTO tasks (
      id, organization_id, project_id, number, title, description,
      status, priority, assignee_id, due_date, created_at, updated_at
    ) VALUES ${placeholders(rows.length, columns)}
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
    values,
  );
}

/**
 * Deterministic scale dataset required by Phase 3:
 * 5 organizations × 10 users × 4 projects × 5,000 tasks = 100,000 tasks.
 *
 * Rows are upserted by stable IDs so rerunning the seed does not duplicate data.
 * All inserts are committed or rolled back as one transaction.
 */
export async function seedDatabase(dataSource: DataSource): Promise<void> {
  await dataSource.transaction(async (manager) => {
    for (
      let organizationIndex = 1;
      organizationIndex <= ORGANIZATION_COUNT;
      organizationIndex += 1
    ) {
      const organizationId = deterministicUuid(
        `phase3:organization:${organizationIndex}`,
      );
      const organizationName = `TaskFlow Organization ${organizationIndex}`;
      await manager.query(
        `INSERT INTO organizations (id, name, slug)
         VALUES ($1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           slug = EXCLUDED.slug`,
        [
          organizationId,
          organizationName,
          `taskflow-organization-${organizationIndex}`,
        ],
      );

      const userIds: string[] = [];
      for (
        let userIndex = 1;
        userIndex <= USERS_PER_ORGANIZATION;
        userIndex += 1
      ) {
        const userId = deterministicUuid(
          `phase3:user:${organizationIndex}:${userIndex}`,
        );
        userIds.push(userId);
        await manager.query(
          `INSERT INTO users (id, organization_id, email, name)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (id) DO UPDATE SET
             organization_id = EXCLUDED.organization_id,
             email = EXCLUDED.email,
             name = EXCLUDED.name`,
          [
            userId,
            organizationId,
            `user${userIndex}@org${organizationIndex}.taskflow.example`,
            `User ${userIndex} Org ${organizationIndex}`,
          ],
        );
      }

      for (
        let projectIndex = 1;
        projectIndex <= PROJECTS_PER_ORGANIZATION;
        projectIndex += 1
      ) {
        const projectId = deterministicUuid(
          `phase3:project:${organizationIndex}:${projectIndex}`,
        );
        const projectKey = `P${organizationIndex}${projectIndex}`;
        await manager.query(
          `INSERT INTO projects (
             id, organization_id, "key", name, description, status, next_task_number
           )
           VALUES ($1, $2, $3, $4, $5, 'ACTIVE', $6)
           ON CONFLICT (id) DO UPDATE SET
             organization_id = EXCLUDED.organization_id,
             "key" = EXCLUDED."key",
             name = EXCLUDED.name,
             description = EXCLUDED.description,
             status = EXCLUDED.status,
             next_task_number = EXCLUDED.next_task_number`,
          [
            projectId,
            organizationId,
            projectKey,
            `Project ${projectIndex} Org ${organizationIndex}`,
            'Deterministic Phase 3 performance dataset',
            TASKS_PER_PROJECT + 1,
          ],
        );

        for (
          let offset = 0;
          offset < TASKS_PER_PROJECT;
          offset += TASK_BATCH_SIZE
        ) {
          const batch: unknown[][] = [];
          const end = Math.min(offset + TASK_BATCH_SIZE, TASKS_PER_PROJECT);
          for (let taskIndex = offset + 1; taskIndex <= end; taskIndex += 1) {
            const taskId = deterministicUuid(
              `phase3:task:${organizationIndex}:${projectIndex}:${taskIndex}`,
            );
            const createdAt = new Date(
              Date.UTC(2025, 0, 1) + taskIndex * 1000 + projectIndex * 10_000,
            ).toISOString();
            batch.push([
              taskId,
              organizationId,
              projectId,
              taskIndex,
              `Task ${taskIndex} for ${projectKey}`,
              `Deterministic seeded task number ${taskIndex}`,
              STATUSES[(taskIndex + projectIndex) % STATUSES.length],
              PRIORITIES[(taskIndex + organizationIndex) % PRIORITIES.length],
              userIds[(taskIndex + projectIndex) % userIds.length],
              null,
              createdAt,
              createdAt,
            ]);
          }
          await insertBatch(manager, batch);
        }
      }
    }
  });
}

async function runSeed(): Promise<void> {
  const { AppDataSource } = await import('./data-source.js');
  await AppDataSource.initialize();
  try {
    await seedDatabase(AppDataSource);
    process.stdout.write(
      'Phase 3 seed applied: 5 organizations, 50 users, 20 projects, 100,000 tasks.\n',
    );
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
