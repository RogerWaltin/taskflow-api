import 'reflect-metadata';
import { setTimeout as delay } from 'node:timers/promises';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PostgresProjectsRepository } from '../src/projects/repositories/projects.repository.postgres.js';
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

// Opt-in: requires a dedicated PostgreSQL test database, because the suite
// truncates tables. Run destructive suites serially:
//
//   $env:DATABASE_TEST_URL='postgresql://taskflow:taskflow@localhost:5433/taskflow_test'
//   npm test -- --no-file-parallelism test/projects.repository.integration.spec.ts
describe.skipIf(!safeTestDatabase)(
  'PostgresProjectsRepository (integration)',
  () => {
    let dataSource: DataSource;
    let repository: PostgresProjectsRepository;
    let orgId: string;
    let otherOrgId: string;

    beforeAll(async () => {
      dataSource = await createMigratedTestDataSource(
        safeTestDatabase?.url as string,
      );
      repository = new PostgresProjectsRepository(dataSource);
    });

    afterAll(async () => {
      if (dataSource?.isInitialized) {
        await dataSource.destroy();
      }
    });

    beforeEach(async () => {
      await truncateAllTables(dataSource);
      orgId = await insertOrganization(dataSource, 'Organization A');
      otherOrgId = await insertOrganization(dataSource, 'Organization B');
    });

    async function createProject(
      organizationId: string,
      key: string,
      name: string,
      description: string | null = null,
    ) {
      const project = await repository.create(organizationId, {
        key,
        name,
        description,
      });

      // Keep createdAt values distinguishable in ordering assertions.
      await delay(5);

      return project;
    }

    it('persists a project with database-generated values and defaults', async () => {
      const project = await repository.create(orgId, {
        key: 'AB',
        name: 'Alpha',
        description: 'First project',
      });

      expect(project).toMatchObject({
        organizationId: orgId,
        key: 'AB',
        name: 'Alpha',
        description: 'First project',
        status: 'ACTIVE',
        nextTaskNumber: 1,
      });
      expect(project.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
      expect(new Date(project.createdAt).toISOString()).toBe(project.createdAt);
      expect(new Date(project.updatedAt).toISOString()).toBe(project.updatedAt);

      const rows = await dataSource.query<{ name: string; status: string }[]>(
        'SELECT name, status FROM projects WHERE id = $1',
        [project.id],
      );

      expect(rows).toEqual([{ name: 'Alpha', status: 'ACTIVE' }]);
    });

    it('enforces project-key uniqueness within an organization but allows reuse across organizations', async () => {
      const first = await createProject(orgId, 'AB', 'First');
      const third = await createProject(otherOrgId, 'AB', 'Third');

      await expect(createProject(orgId, 'AB', 'Second')).rejects.toThrow(
        /projects_organization_id_key_uq/,
      );

      expect(first.key).toBe('AB');
      expect(third.key).toBe('AB');
    });

    it('scopes reads by organization', async () => {
      const project = await createProject(orgId, 'AB', 'Only project');

      expect(await repository.findById(orgId, project.id)).toMatchObject({
        id: project.id,
      });
      expect(await repository.findById(otherOrgId, project.id)).toBeNull();
    });

    it('filters by organization and status, paginates, and reports the total', async () => {
      const active = await createProject(orgId, 'A1', 'Active project');
      const archived = await createProject(orgId, 'A2', 'Archived project');
      await repository.update(orgId, archived.id, { status: 'ARCHIVED' });
      await createProject(otherOrgId, 'B1', 'Foreign project');

      const all = await repository.list(orgId, {
        page: 1,
        limit: 20,
        sort: [{ field: 'name', direction: 'asc' }],
      });

      expect(all.total).toBe(2);
      expect(all.items.map((item) => item.id)).toEqual([
        active.id,
        archived.id,
      ]);

      const onlyArchived = await repository.list(orgId, {
        page: 1,
        limit: 20,
        status: ['ARCHIVED'],
      });

      expect(onlyArchived.total).toBe(1);
      expect(onlyArchived.items[0]?.id).toBe(archived.id);

      const pageOne = await repository.list(orgId, {
        page: 1,
        limit: 1,
      });
      const pageTwo = await repository.list(orgId, {
        page: 2,
        limit: 1,
      });

      expect(pageOne.items).toHaveLength(1);
      expect(pageOne.total).toBe(2);
      expect(pageTwo.items).toHaveLength(1);
      expect(pageTwo.total).toBe(2);
      expect(pageTwo.items[0]?.id).not.toBe(pageOne.items[0]?.id);
    });

    it('orders by name, key, and creation time with explicit directions', async () => {
      const beta = await createProject(orgId, 'B1', 'Beta');
      const alpha = await createProject(orgId, 'A1', 'Alpha');
      const gamma = await createProject(orgId, 'C1', 'Gamma');

      const byName = await repository.list(orgId, {
        page: 1,
        limit: 20,
        sort: [{ field: 'name', direction: 'asc' }],
      });
      expect(byName.items.map((item) => item.name)).toEqual([
        'Alpha',
        'Beta',
        'Gamma',
      ]);

      const byKeyDesc = await repository.list(orgId, {
        page: 1,
        limit: 20,
        sort: [{ field: 'key', direction: 'desc' }],
      });
      expect(byKeyDesc.items.map((item) => item.key)).toEqual([
        'C1',
        'B1',
        'A1',
      ]);

      const defaultOrder = await repository.list(orgId, {
        page: 1,
        limit: 20,
      });
      expect(defaultOrder.items.map((item) => item.id)).toEqual([
        gamma.id,
        alpha.id,
        beta.id,
      ]);
    });

    it('updates supplied fields, persists explicit nulls, and bumps updatedAt', async () => {
      const project = await createProject(orgId, 'AB', 'Original', 'Details');
      await delay(5);

      const updated = await repository.update(orgId, project.id, {
        name: 'Renamed',
        description: null,
        status: 'ARCHIVED',
        nextTaskNumber: 7,
      });

      expect(updated).toMatchObject({
        id: project.id,
        key: 'AB',
        name: 'Renamed',
        description: null,
        status: 'ARCHIVED',
        nextTaskNumber: 7,
      });
      expect(updated?.updatedAt).not.toBe(project.updatedAt);

      const reloaded = await repository.findById(orgId, project.id);
      expect(reloaded).toMatchObject({
        name: 'Renamed',
        description: null,
        status: 'ARCHIVED',
        nextTaskNumber: 7,
      });
    });

    it('returns null instead of updating another organization project', async () => {
      const project = await createProject(orgId, 'AB', 'Original');

      const updated = await repository.update(otherOrgId, project.id, {
        name: 'Hijacked',
      });

      expect(updated).toBeNull();
      expect(await repository.findById(orgId, project.id)).toMatchObject({
        name: 'Original',
      });
    });

    it('does not bump updatedAt when an update changes nothing', async () => {
      const project = await createProject(orgId, 'AB', 'Original');
      await delay(5);

      const unchanged = await repository.update(orgId, project.id, {
        name: 'Original',
      });

      expect(unchanged?.updatedAt).toBe(project.updatedAt);
    });

    it('deletes only projects belonging to the organization', async () => {
      const project = await createProject(orgId, 'AB', 'Delete me');

      expect(await repository.delete(otherOrgId, project.id)).toBe(false);
      expect(await repository.findById(orgId, project.id)).not.toBeNull();

      expect(await repository.delete(orgId, project.id)).toBe(true);
      expect(await repository.findById(orgId, project.id)).toBeNull();
    });
  },
);
