import 'reflect-metadata';
import { DataSource } from 'typeorm';
import type { Logger, QueryRunner } from 'typeorm';

import { AppDataSource } from './data-source.js';
import { PostgresTasksRepository } from '../tasks/Repositories/tasks.repository.postgres.js';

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
    const organizations = await dataSource.query<{ id: string }[]>(
      `SELECT id FROM organizations
       ORDER BY name
       LIMIT 1`,
    );
    const organizationId = process.argv[2] ?? organizations[0]?.id;
    if (!organizationId) {
      throw new Error('No organization found. Run the Phase 3 seed first.');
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
