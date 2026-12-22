import { UnauthenticatedException } from '../src/common/errors/app.exception.js';
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PostgresProjectsRepository } from '../src/projects/repositories/projects.repository.postgres.js';
import { PostgresTasksRepository } from '../src/tasks/Repositories/tasks.repository.postgres.js';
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

// Opt-in: requires a dedicated PostgreSQL test database, because the suite
// truncates tables. Run destructive suites serially:
//
//   $env:DATABASE_TEST_URL='postgresql://taskflow:taskflow@localhost:5433/taskflow_test'
//   npm test -- --no-file-parallelism test/tasks.repository.integration.spec.ts
describe.skipIf(!safeTestDatabase)(
  'PostgresTasksRepository (integration)',
  () => {
    let dataSource: DataSource;
    let repository: PostgresTasksRepository;
    let projectsRepository: PostgresProjectsRepository;
    let orgId: string;
    let otherOrgId: string;
    let projectId: string;
    let secondProjectId: string;
    let otherOrgProjectId: string;
    let assigneeId: string;
    let otherAssigneeId: string;

    beforeAll(async () => {
      dataSource = await createMigratedTestDataSource(
        safeTestDatabase?.url as string,
      );
      repository = new PostgresTasksRepository(dataSource);
      projectsRepository = new PostgresProjectsRepository(dataSource);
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

      projectId = (
        await projectsRepository.create(orgId, {
          key: 'PA',
          name: 'Project A',
        })
      ).id;
      secondProjectId = (
        await projectsRepository.create(orgId, {
          key: 'PB',
          name: 'Project B',
        })
      ).id;
      otherOrgProjectId = (
        await projectsRepository.create(otherOrgId, {
          key: 'PC',
          name: 'Project C',
        })
      ).id;

      assigneeId = await insertUser(dataSource, orgId, 'Assignee A');
      otherAssigneeId = await insertUser(dataSource, orgId, 'Assignee B');
    });

    it('persists a task with defaults, generated values, and ISO timestamps', async () => {
      const task = await repository.create(orgId, projectId, 1, {
        title: 'First task',
      });

      expect(task).toMatchObject({
        organizationId: orgId,
        projectId,
        number: 1,
        title: 'First task',
        description: null,
        status: 'TODO',
        priority: 'MEDIUM',
        assigneeId: null,
        dueDate: null,
      });
      expect(task.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
      expect(new Date(task.createdAt).toISOString()).toBe(task.createdAt);
      expect(new Date(task.updatedAt).toISOString()).toBe(task.updatedAt);

      const rows = await dataSource.query<
        { number: number; status: string; priority: string }[]
      >('SELECT number, status, priority FROM tasks WHERE id = $1', [task.id]);

      expect(rows).toEqual([{ number: 1, status: 'TODO', priority: 'MEDIUM' }]);
    });

    it('persists createdById and reloads it through findById', async () => {
      const task = await repository.create(orgId, projectId, 1, {
        title: 'Attributed task',
        createdById: assigneeId,
      });

      expect(task.createdById).toBe(assigneeId);
      await expect(repository.findById(orgId, task.id)).resolves.toMatchObject({
        createdById: assigneeId,
      });
      const rows = await dataSource.query<{ created_by_id: string }[]>(
        'SELECT created_by_id FROM tasks WHERE id = $1',
        [task.id],
      );
      expect(rows).toEqual([{ created_by_id: assigneeId }]);
    });

    it('rejects a creator that does not exist instead of failing the FK', async () => {
      await expect(
        repository.create(orgId, projectId, 1, {
          title: 'Ghost creator',
          createdById: '99999999-9999-4999-8999-999999999999',
        }),
      ).rejects.toBeInstanceOf(UnauthenticatedException);
    });

    it('rejects a creator from another organization', async () => {
      const foreignCreator = await insertUser(dataSource, otherOrgId);
      await expect(
        repository.create(orgId, projectId, 1, {
          title: 'Foreign creator',
          createdById: foreignCreator,
        }),
      ).rejects.toBeInstanceOf(UnauthenticatedException);
    });

    it('rejects an inactive creator', async () => {
      await dataSource.query(
        'UPDATE users SET is_active = FALSE WHERE id = $1',
        [assigneeId],
      );
      await expect(
        repository.create(orgId, projectId, 1, {
          title: 'Inactive creator',
          createdById: assigneeId,
        }),
      ).rejects.toBeInstanceOf(UnauthenticatedException);
    });

    it('persists optional fields and reloads them in the domain shape', async () => {
      const task = await repository.create(orgId, projectId, 2, {
        title: 'Detailed task',
        description: 'Some details',
        priority: 'URGENT',
        assigneeId,
        dueDate: '2026-03-15T12:30:00.000Z',
      });

      expect(task).toMatchObject({
        description: 'Some details',
        priority: 'URGENT',
        assigneeId,
        dueDate: '2026-03-15T12:30:00.000Z',
      });

      expect(await repository.findById(orgId, task.id)).toEqual(task);
    });

    it('rejects an assignee from another organization at the database boundary', async () => {
      const otherUser = await insertUser(
        dataSource,
        otherOrgId,
        'Foreign assignee',
      );

      await expect(
        repository.create(orgId, projectId, 3, {
          title: 'Cross-tenant task',
          assigneeId: otherUser,
        }),
      ).rejects.toThrow();
    });

    it('scopes reads by organization', async () => {
      const task = await repository.create(orgId, projectId, 1, {
        title: 'Scoped task',
      });

      expect(await repository.findById(orgId, task.id)).toMatchObject({
        id: task.id,
      });
      expect(await repository.findById(otherOrgId, task.id)).toBeNull();
    });

    it('lists only tasks for the requested project and organization in default order', async () => {
      await repository.create(orgId, projectId, 1, { title: 'One' });
      await repository.create(orgId, projectId, 3, { title: 'Three' });
      await repository.create(orgId, projectId, 2, { title: 'Two' });
      await repository.create(orgId, secondProjectId, 4, {
        title: 'Other project',
      });
      await repository.create(otherOrgId, otherOrgProjectId, 5, {
        title: 'Other organization',
      });

      const result = await repository.findByProject(orgId, projectId, {
        page: 1,
        limit: 20,
      });

      expect(result.total).toBe(3);
      expect(result.items.map((task) => task.number)).toEqual([3, 2, 1]);
    });

    it('filters by status, priority, assignee, and unassigned state', async () => {
      const inProgress = await repository.create(orgId, projectId, 1, {
        title: 'In progress',
        priority: 'HIGH',
        assigneeId,
      });
      await repository.update(orgId, inProgress.id, { status: 'IN_PROGRESS' });
      await repository.create(orgId, projectId, 2, {
        title: 'Low priority',
        priority: 'LOW',
        assigneeId: otherAssigneeId,
      });
      await repository.create(orgId, projectId, 3, {
        title: 'Unassigned',
      });

      const byStatus = await repository.findByProject(orgId, projectId, {
        status: ['IN_PROGRESS'],
        page: 1,
        limit: 20,
      });
      expect(byStatus.items.map((task) => task.title)).toEqual(['In progress']);

      const byPriority = await repository.findByProject(orgId, projectId, {
        priority: ['LOW', 'HIGH'],
        page: 1,
        limit: 20,
      });
      expect(byPriority.total).toBe(2);

      const byAssignee = await repository.findByProject(orgId, projectId, {
        assigneeId,
        page: 1,
        limit: 20,
      });
      expect(byAssignee.items.map((task) => task.title)).toEqual([
        'In progress',
      ]);

      const unassigned = await repository.findByProject(orgId, projectId, {
        unassigned: true,
        page: 1,
        limit: 20,
      });
      expect(unassigned.items.map((task) => task.title)).toEqual([
        'Unassigned',
      ]);

      const assigned = await repository.findByProject(orgId, projectId, {
        unassigned: false,
        page: 1,
        limit: 20,
      });
      expect(assigned.total).toBe(2);
    });

    it('orders priorities by domain rank and due dates with null ordering', async () => {
      await repository.create(orgId, projectId, 1, {
        title: 'Low',
        priority: 'LOW',
        dueDate: '2026-01-15T00:00:00.000Z',
      });
      await repository.create(orgId, projectId, 2, {
        title: 'Urgent',
        priority: 'URGENT',
        dueDate: '2026-02-15T00:00:00.000Z',
      });
      const high = await repository.create(orgId, projectId, 3, {
        title: 'High',
        priority: 'HIGH',
        dueDate: null,
      });
      await repository.update(orgId, high.id, { priority: null });

      const byPriority = await repository.findByProject(orgId, projectId, {
        page: 1,
        limit: 20,
        sort: [{ field: 'priority', direction: 'asc' }],
      });
      expect(byPriority.items.map((task) => task.title)).toEqual([
        'High',
        'Low',
        'Urgent',
      ]);

      const dueDateAsc = await repository.findByProject(orgId, projectId, {
        page: 1,
        limit: 20,
        sort: [{ field: 'dueDate', direction: 'asc' }],
      });
      expect(dueDateAsc.items.map((task) => task.dueDate)).toEqual([
        null,
        '2026-01-15T00:00:00.000Z',
        '2026-02-15T00:00:00.000Z',
      ]);

      const dueDateDesc = await repository.findByProject(orgId, projectId, {
        page: 1,
        limit: 20,
        sort: [{ field: 'dueDate', direction: 'desc' }],
      });
      expect(dueDateDesc.items.map((task) => task.dueDate)).toEqual([
        '2026-02-15T00:00:00.000Z',
        '2026-01-15T00:00:00.000Z',
        null,
      ]);
    });

    it('returns page slices and the total matching task count', async () => {
      for (let number = 1; number <= 5; number += 1) {
        await repository.create(orgId, projectId, number, {
          title: `Task ${number}`,
        });
      }

      const pageOne = await repository.findByProject(orgId, projectId, {
        page: 1,
        limit: 2,
      });
      const pageThree = await repository.findByProject(orgId, projectId, {
        page: 3,
        limit: 2,
      });
      const pageFour = await repository.findByProject(orgId, projectId, {
        page: 4,
        limit: 2,
      });

      expect(pageOne.items.map((task) => task.number)).toEqual([5, 4]);
      expect(pageOne.total).toBe(5);
      expect(pageThree.items.map((task) => task.number)).toEqual([1]);
      expect(pageThree.total).toBe(5);
      expect(pageFour).toEqual({ items: [], total: 5 });
    });

    it('updates supplied fields, persists explicit nulls, and reloads them', async () => {
      const task = await repository.create(orgId, projectId, 1, {
        title: 'Original',
        description: 'Details',
        priority: 'HIGH',
        assigneeId,
        dueDate: '2026-04-01T00:00:00.000Z',
      });

      const updated = await repository.update(orgId, task.id, {
        title: 'Changed',
        description: null,
        priority: 'LOW',
        assigneeId: null,
        dueDate: null,
        status: 'IN_PROGRESS',
      });

      expect(updated).toMatchObject({
        id: task.id,
        title: 'Changed',
        description: null,
        priority: 'LOW',
        assigneeId: null,
        dueDate: null,
        status: 'IN_PROGRESS',
      });

      expect(await repository.findById(orgId, task.id)).toEqual(updated);
    });

    it('returns null instead of updating another organization task', async () => {
      const task = await repository.create(orgId, projectId, 1, {
        title: 'Original',
      });

      expect(
        await repository.update(otherOrgId, task.id, { title: 'Hijacked' }),
      ).toBeNull();
      expect(await repository.findById(orgId, task.id)).toMatchObject({
        title: 'Original',
      });
    });

    it('deletes one task only within its organization', async () => {
      const task = await repository.create(orgId, projectId, 1, {
        title: 'Delete me',
      });

      expect(await repository.delete(otherOrgId, task.id)).toBe(false);
      expect(await repository.findById(orgId, task.id)).not.toBeNull();

      expect(await repository.delete(orgId, task.id)).toBe(true);
      expect(await repository.findById(orgId, task.id)).toBeNull();
    });

    it('deletes all tasks for one project and organization only', async () => {
      const sameProject = await repository.create(orgId, projectId, 1, {
        title: 'Delete me',
      });
      const otherProject = await repository.create(orgId, secondProjectId, 1, {
        title: 'Keep project',
      });
      const otherOrganization = await repository.create(
        otherOrgId,
        otherOrgProjectId,
        1,
        { title: 'Keep organization' },
      );

      await repository.deleteByProject(orgId, projectId);

      expect(await repository.findById(orgId, sameProject.id)).toBeNull();
      expect(await repository.findById(orgId, otherProject.id)).not.toBeNull();
      expect(
        await repository.findById(otherOrgId, otherOrganization.id),
      ).not.toBeNull();
    });
  },
);
