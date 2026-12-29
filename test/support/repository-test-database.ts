import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';

import { databaseEntities } from '../../src/database/entities/index.js';
import { InitialSchema1764585600000 } from '../../src/database/migrations/1764585600000-InitialSchema.js';
import { PhaseThreeIntegrityConstraints1765238400000 } from '../../src/database/migrations/1765238400000-PhaseThreeIntegrityConstraints.js';
import { TaskFeedIndexes1765238401000 } from '../../src/database/migrations/1765238401000-TaskFeedIndexes.js';
import { PhaseFourAuthFoundation1797244200000 } from '../../src/database/migrations/1797244200000-PhaseFourAuthFoundation.js';
import { RefreshTokenSessions1797330600000 } from '../../src/database/migrations/1797330600000-RefreshTokenSessions.js';
import { TaskCreatorAttribution1797417000000 } from '../../src/database/migrations/1797417000000-TaskCreatorAttribution.js';
import { NotificationLogs1797500000000 } from '../../src/database/migrations/1797500000000-NotificationLogs.js';

const FIXED_TIMESTAMP = '2026-01-01T00:00:00.000Z';

/**
 * Creates a real PostgreSQL DataSource for opt-in repository and API tests.
 * Committed migrations remain the schema source of truth; synchronize is
 * deliberately disabled so these suites fail if migrations and entities drift.
 */
export async function createMigratedTestDataSource(
  url: string,
): Promise<DataSource> {
  const dataSource = new DataSource({
    type: 'postgres',
    url,
    entities: databaseEntities,
    migrations: [
      InitialSchema1764585600000,
      PhaseThreeIntegrityConstraints1765238400000,
      TaskFeedIndexes1765238401000,
      PhaseFourAuthFoundation1797244200000,
      RefreshTokenSessions1797330600000,
      TaskCreatorAttribution1797417000000,
      NotificationLogs1797500000000,
    ],
    synchronize: false,
    installExtensions: false,
    uuidExtension: 'pgcrypto',
  });

  await dataSource.initialize();
  await dataSource.runMigrations();
  return dataSource;
}

/**
 * Destructive suites share one database in local runs, so they must be run
 * with --no-file-parallelism. Truncating all tenant tables keeps tests isolated.
 */
export async function truncateAllTables(dataSource: DataSource): Promise<void> {
  await dataSource.query(
    'TRUNCATE TABLE notification_logs, refresh_tokens, tasks, projects, users, organizations CASCADE',
  );
}

export async function insertOrganization(
  dataSource: DataSource,
  name = `Organization ${randomUUID()}`,
  id = randomUUID(),
): Promise<string> {
  await dataSource.query(
    `INSERT INTO organizations (id, name, created_at, updated_at)
     VALUES ($1, $2, $3, $4)`,
    [id, name, FIXED_TIMESTAMP, FIXED_TIMESTAMP],
  );
  return id;
}

export async function insertUser(
  dataSource: DataSource,
  organizationId: string,
  name = `User ${randomUUID()}`,
  id = randomUUID(),
): Promise<string> {
  // Test accounts are active users: the Phase 4 schema defaults
  // is_active to false for legacy rows, and repository creator checks
  // (and login semantics) require an active creator.
  await dataSource.query(
    `INSERT INTO users (id, organization_id, email, name, is_active, created_at, updated_at)
     VALUES ($1, $2, $3, $4, TRUE, $5, $6)`,
    [
      id,
      organizationId,
      `user-${id}@example.com`,
      name,
      FIXED_TIMESTAMP,
      FIXED_TIMESTAMP,
    ],
  );
  return id;
}
