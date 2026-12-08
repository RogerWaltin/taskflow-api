import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PostgresUnitOfWork } from '../src/database/postgres-unit-of-work.js';
import { PostgresProjectsRepository } from '../src/projects/repositories/projects.repository.postgres.js';
import { PostgresTasksRepository } from '../src/tasks/Repositories/tasks.repository.postgres.js';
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
//   npm test -- --no-file-parallelism test/unit-of-work.integration.spec.ts
describe.skipIf(!safeTestDatabase)('PostgresUnitOfWork (integration)', () => {
  let dataSource: DataSource;
  let unitOfWork: PostgresUnitOfWork;
  let projectsRepository: PostgresProjectsRepository;
  let tasksRepository: PostgresTasksRepository;
  let orgId: string;
  let otherOrgId: string;
  let projectId: string;

  beforeAll(async () => {
    dataSource = await createMigratedTestDataSource(
      safeTestDatabase?.url as string,
    );
    unitOfWork = new PostgresUnitOfWork(dataSource);
    projectsRepository = new PostgresProjectsRepository(dataSource);
    tasksRepository = new PostgresTasksRepository(dataSource);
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
  });

  it('serializes concurrent task-number allocation', async () => {
    const tasks = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        unitOfWork.run(async ({ projects, tasks }) => {
          const project = await projects.findByIdForUpdate(orgId, projectId);

          if (!project) {
            throw new Error('Project disappeared');
          }

          const task = await tasks.create(
            orgId,
            projectId,
            project.nextTaskNumber,
            { title: `Task ${index + 1}` },
          );

          await projects.update(orgId, projectId, {
            nextTaskNumber: project.nextTaskNumber + 1,
          });

          return task;
        }),
      ),
    );

    expect(tasks.map((task) => task.number).sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5,
    ]);

    await expect(
      projectsRepository.findById(orgId, projectId),
    ).resolves.toMatchObject({ nextTaskNumber: 6 });
    await expect(
      tasksRepository.findByProject(orgId, projectId, {
        page: 1,
        limit: 20,
      }),
    ).resolves.toMatchObject({ total: 5 });
  });

  it('rolls back task creation and the counter when the callback fails', async () => {
    await expect(
      unitOfWork.run(async ({ projects, tasks }) => {
        const project = await projects.findByIdForUpdate(orgId, projectId);

        if (!project) {
          throw new Error('Project disappeared');
        }

        await tasks.create(orgId, projectId, project.nextTaskNumber, {
          title: 'Rolled back task',
        });
        await projects.update(orgId, projectId, {
          nextTaskNumber: project.nextTaskNumber + 1,
        });

        throw new Error('forced rollback');
      }),
    ).rejects.toThrow('forced rollback');

    await expect(
      tasksRepository.findByProject(orgId, projectId, {
        page: 1,
        limit: 20,
      }),
    ).resolves.toMatchObject({ total: 0 });
    await expect(
      projectsRepository.findById(orgId, projectId),
    ).resolves.toMatchObject({ nextTaskNumber: 1 });
  });

  it('rolls back a bulk task insert and counter update when the transaction fails', async () => {
    await expect(
      unitOfWork.run(async ({ projects, tasks }) => {
        const project = await projects.findByIdForUpdate(orgId, projectId);
        if (!project) throw new Error('Project disappeared');

        await tasks.bulkCreate(
          orgId,
          projectId,
          project.nextTaskNumber,
          Array.from({ length: 40 }, (_, index) => ({
            title: `Bulk task ${index + 1}`,
          })),
        );
        await projects.update(orgId, projectId, {
          nextTaskNumber: project.nextTaskNumber + 40,
        });

        throw new Error('forced bulk rollback');
      }),
    ).rejects.toThrow('forced bulk rollback');

    await expect(
      tasksRepository.findByProject(orgId, projectId, {
        page: 1,
        limit: 50,
      }),
    ).resolves.toMatchObject({ total: 0 });
    await expect(
      projectsRepository.findById(orgId, projectId),
    ).resolves.toMatchObject({ nextTaskNumber: 1 });
  });

  it('rolls back task cleanup when a project deletion transaction fails', async () => {
    const task = await tasksRepository.create(orgId, projectId, 1, {
      title: 'Keep me',
    });

    await expect(
      unitOfWork.run(async ({ projects, tasks }) => {
        const project = await projects.findByIdForUpdate(orgId, projectId);

        if (!project) {
          throw new Error('Project disappeared');
        }

        await tasks.deleteByProject(orgId, projectId);

        throw new Error('forced deletion rollback');
      }),
    ).rejects.toThrow('forced deletion rollback');

    await expect(
      tasksRepository.findById(orgId, task.id),
    ).resolves.toMatchObject({ id: task.id });
  });

  it('does not lock another organization project', async () => {
    await expect(
      unitOfWork.run(({ projects }) =>
        projects.findByIdForUpdate(otherOrgId, projectId),
      ),
    ).resolves.toBeNull();
  });
});
