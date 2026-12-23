import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PostgresProjectsRepository } from '../src/projects/repositories/projects.repository.postgres.js';
import { PostgresTasksRepository } from '../src/tasks/Repositories/tasks.repository.postgres.js';
import type { TaskStatus } from '../src/tasks/tasks.types.js';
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

// Opt-in: requires a dedicated PostgreSQL test database, because the
// suite truncates tables. Run serially:
//
//   docker compose up -d postgres
//   $env:DATABASE_TEST_URL='postgresql://taskflow:taskflow@localhost:5433/taskflow_test'
//   npm test -- --no-file-parallelism test/project-statistics.integration.spec.ts
describe.skipIf(!safeTestDatabase)(
  'PostgresTasksRepository.getProjectStatistics (integration)',
  () => {
    let dataSource: DataSource;
    let tasksRepository: PostgresTasksRepository;
    let projectsRepository: PostgresProjectsRepository;
    let orgId: string;
    let otherOrgId: string;
    let projectId: string;
    let emptyProjectId: string;
    let otherOrgProjectId: string;

    async function addTask(
      taskOrgId: string,
      taskProjectId: string,
      title: string,
      status: TaskStatus,
    ): Promise<void> {
      const task = await tasksRepository.create(
        taskOrgId,
        taskProjectId,
        await nextTaskNumber(taskOrgId, taskProjectId),
        { title },
      );
      if (status !== 'TODO') {
        await tasksRepository.update(taskOrgId, task.id, { status });
      }
    }

    async function nextTaskNumber(
      taskOrgId: string,
      taskProjectId: string,
    ): Promise<number> {
      const { total } = await tasksRepository.findByProject(
        taskOrgId,
        taskProjectId,
        { page: 1, limit: 1 },
      );
      return total + 1;
    }

    beforeAll(async () => {
      dataSource = await createMigratedTestDataSource(
        safeTestDatabase?.url as string,
      );
      tasksRepository = new PostgresTasksRepository(dataSource);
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
        await projectsRepository.create(orgId, { key: 'PA', name: 'Project A' })
      ).id;
      emptyProjectId = (
        await projectsRepository.create(orgId, { key: 'PB', name: 'Project B' })
      ).id;
      otherOrgProjectId = (
        await projectsRepository.create(otherOrgId, {
          key: 'PC',
          name: 'Project C',
        })
      ).id;
    });

    it('aggregates total and per-status counts in the database', async () => {
      await addTask(orgId, projectId, 'todo one', 'TODO');
      await addTask(orgId, projectId, 'todo two', 'TODO');
      await addTask(orgId, projectId, 'wip', 'IN_PROGRESS');
      await addTask(orgId, projectId, 'review', 'IN_REVIEW');
      await addTask(orgId, projectId, 'done', 'DONE');

      await expect(
        tasksRepository.getProjectStatistics(orgId, projectId),
      ).resolves.toEqual({
        totalTasks: 5,
        todo: 2,
        inProgress: 1,
        inReview: 1,
        done: 1,
      });
    });

    it('returns all zeros for a project with no tasks', async () => {
      await expect(
        tasksRepository.getProjectStatistics(orgId, emptyProjectId),
      ).resolves.toEqual({
        totalTasks: 0,
        todo: 0,
        inProgress: 0,
        inReview: 0,
        done: 0,
      });
    });

    it('scopes counts to the organisation and project', async () => {
      await addTask(orgId, projectId, 'mine', 'DONE');
      await addTask(orgId, emptyProjectId, 'sibling project', 'DONE');
      await addTask(otherOrgId, otherOrgProjectId, 'foreign', 'DONE');

      // Only this organisation's tasks in this project are counted.
      await expect(
        tasksRepository.getProjectStatistics(orgId, projectId),
      ).resolves.toEqual({
        totalTasks: 1,
        todo: 0,
        inProgress: 0,
        inReview: 0,
        done: 1,
      });

      // The same project id under another organisation sees nothing:
      // the WHERE clause carries both predicates.
      await expect(
        tasksRepository.getProjectStatistics(otherOrgId, projectId),
      ).resolves.toEqual({
        totalTasks: 0,
        todo: 0,
        inProgress: 0,
        inReview: 0,
        done: 0,
      });
    });
  },
);
