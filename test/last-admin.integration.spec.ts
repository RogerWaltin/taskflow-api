import 'reflect-metadata';
import { LastAdminException } from '../src/common/errors/app.exception.js';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PasswordHasher } from '../src/auth/password-hasher.service.js';
import { PostgresUnitOfWork } from '../src/database/postgres-unit-of-work.js';
import { UserRole } from '../src/users/user-role.enum.js';
import { PostgresUsersRepository } from '../src/users/repositories/users.repository.postgres.js';
import { UsersService } from '../src/users/users.service.js';
import {
  createMigratedTestDataSource,
  insertOrganization,
  truncateAllTables,
} from './support/repository-test-database.js';
import { assertSafeTestDatabaseUrl } from './support/safe-test-database.js';

const databaseTestUrl = process.env.DATABASE_TEST_URL;
const safeTestDatabase = databaseTestUrl
  ? assertSafeTestDatabaseUrl(databaseTestUrl)
  : undefined;

const FIXED_TIMESTAMP = '2026-01-01T00:00:00.000Z';

async function insertAdmin(
  dataSource: DataSource,
  organizationId: string,
  overrides: { isActive?: boolean } = {},
): Promise<string> {
  const id = randomUUID();
  await dataSource.query(
    `INSERT INTO users (id, organization_id, email, name, password_hash, role, is_active, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, 'ADMIN', $6, $7, $8)`,
    [
      id,
      organizationId,
      `admin-${id}@example.com`,
      'Admin',
      'not-a-real-hash',
      overrides.isActive ?? true,
      FIXED_TIMESTAMP,
      FIXED_TIMESTAMP,
    ],
  );
  return id;
}

// Opt-in real-PostgreSQL coverage of the last-admin transaction. Run with:
//   $env:DATABASE_TEST_URL='postgresql://taskflow:taskflow@localhost:5433/taskflow_test'
//   npm test -- --no-file-parallelism test/last-admin.integration.spec.ts
describe.skipIf(!safeTestDatabase)('last-admin protection (PostgreSQL)', () => {
  let dataSource: DataSource;
  let service: UsersService;
  let organizationId: string;

  async function countActiveAdmins(): Promise<number> {
    const rows = await dataSource.query<{ count: string }[]>(
      `SELECT COUNT(*)::text AS count FROM users
       WHERE organization_id = $1 AND role = 'ADMIN' AND is_active = TRUE`,
      [organizationId],
    );
    return Number(rows[0].count);
  }

  beforeAll(async () => {
    dataSource = await createMigratedTestDataSource(
      safeTestDatabase?.url as string,
    );
    service = new UsersService(
      new PostgresUsersRepository(dataSource),
      new PostgresUnitOfWork(dataSource),
      {} as PasswordHasher,
    );
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      await dataSource.destroy();
    }
  });

  beforeEach(async () => {
    await truncateAllTables(dataSource);
    organizationId = await insertOrganization(dataSource, 'Admin Org');
  });

  it('cannot demote the only active ADMIN', async () => {
    const adminId = await insertAdmin(dataSource, organizationId);

    await expect(
      service.changeRole(organizationId, adminId, UserRole.MEMBER),
    ).rejects.toBeInstanceOf(LastAdminException);

    expect(await countActiveAdmins()).toBe(1);
  });

  it('ignores inactive ADMINs when counting', async () => {
    const activeId = await insertAdmin(dataSource, organizationId);
    await insertAdmin(dataSource, organizationId, { isActive: false });

    await expect(
      service.changeRole(organizationId, activeId, UserRole.MEMBER),
    ).rejects.toBeInstanceOf(LastAdminException);

    expect(await countActiveAdmins()).toBe(1);
  });

  it('allows demoting one of two active ADMINs', async () => {
    const firstId = await insertAdmin(dataSource, organizationId);
    await insertAdmin(dataSource, organizationId);

    const result = await service.changeRole(
      organizationId,
      firstId,
      UserRole.MEMBER,
    );

    expect(result.role).toBe(UserRole.MEMBER);
    expect(await countActiveAdmins()).toBe(1);
  });

  it('keeps at least one active ADMIN under concurrent demotions', async () => {
    const firstId = await insertAdmin(dataSource, organizationId);
    const secondId = await insertAdmin(dataSource, organizationId);

    const results = await Promise.allSettled([
      service.changeRole(organizationId, firstId, UserRole.MEMBER),
      service.changeRole(organizationId, secondId, UserRole.MEMBER),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
      LastAdminException,
    );
    expect(await countActiveAdmins()).toBe(1);
  });
});
