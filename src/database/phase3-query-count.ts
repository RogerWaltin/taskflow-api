import 'reflect-metadata';
import { DataSource } from 'typeorm';
import type { Logger } from 'typeorm';

import { PostgresTasksRepository } from '../tasks/Repositories/tasks.repository.postgres.js';
import { AppDataSource } from './data-source.js';

class QueryCounter {
  count = 0;

  readonly logger: Logger = {
    logQuery: () => {
      this.count += 1;
    },
    logQueryError: () => undefined,
    logQuerySlow: () => undefined,
    logSchemaBuild: () => undefined,
    logMigration: () => undefined,
    log: () => undefined,
  };

  reset(): void {
    this.count = 0;
  }
}

async function main(): Promise<void> {
  const counter = new QueryCounter();
  const dataSource = new DataSource({
    ...AppDataSource.options,
    logging: ['query'],
    logger: counter.logger,
  });

  await dataSource.initialize();
  try {
    const requestedOrganizationId = process.argv[2];
    const organizations = await dataSource.query<
      { id: string; task_count: string }[]
    >(
      `SELECT organization.id, COUNT(task.id)::text AS task_count
       FROM organizations AS organization
       LEFT JOIN tasks AS task ON task.organization_id = organization.id
       GROUP BY organization.id
       ORDER BY COUNT(task.id) DESC, organization.id
       LIMIT 1`,
    );
    const organizationId = requestedOrganizationId ?? organizations[0]?.id;
    if (!organizationId) {
      throw new Error('No organization found. Run the Phase 3 seed first.');
    }
    const selectedOrganization = await dataSource.query<
      { task_count: string }[]
    >(
      `SELECT COUNT(*)::text AS task_count FROM tasks WHERE organization_id = $1`,
      [organizationId],
    );
    const taskCount = Number(selectedOrganization[0]?.task_count ?? 0);
    if (taskCount < 50) {
      throw new Error(
        `Organization ${organizationId} has only ${taskCount} tasks. Seed the 100k-task dataset or pass an organization UUID with at least 50 tasks.`,
      );
    }

    const naiveCounts: Record<number, number> = {};
    const optimizedCounts: Record<number, number> = {};
    const repository = new PostgresTasksRepository(dataSource);

    for (const limit of [5, 50]) {
      counter.reset();
      const rows = await dataSource.query<
        { id: string; project_id: string; assignee_id: string | null }[]
      >(
        `SELECT id, project_id, assignee_id
         FROM tasks
         WHERE organization_id = $1
         ORDER BY created_at DESC, id DESC
         LIMIT $2`,
        [organizationId, limit],
      );
      for (const row of rows) {
        await dataSource.query(
          `SELECT id, "key", name
           FROM projects
           WHERE organization_id = $1 AND id = $2`,
          [organizationId, row.project_id],
        );
        await dataSource.query(
          `SELECT id, name
           FROM users
           WHERE organization_id = $1 AND id = $2`,
          [organizationId, row.assignee_id],
        );
      }
      naiveCounts[limit] = counter.count;

      counter.reset();
      await repository.findFeed(organizationId, { limit });
      optimizedCounts[limit] = counter.count;
    }

    process.stdout.write(
      `${JSON.stringify(
        {
          organizationId,
          organizationTaskCount: taskCount,
          baseline:
            'Synthetic N+1 access pattern; not a replay of a historical implementation.',
          naiveNPlusOneStatementCounts: naiveCounts,
          joinedFeedStatementCounts: optimizedCounts,
          expectedInvariant:
            'The joined feed statement count should not increase with page size.',
        },
        null,
        2,
      )}\n`,
    );
  } finally {
    await dataSource.destroy();
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown error';
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
