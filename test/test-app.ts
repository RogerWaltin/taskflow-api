import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { AppModule } from '../src/app.module.js';
import { ProjectsRepository } from '../src/projects/repositories/projects.repository.js';
import { InMemoryProjectsRepository } from '../src/projects/repositories/projects.repository.memory.js';
import { TasksRepository } from '../src/tasks/Repositories/tasks.repository.js';
import { InMemoryTasksRepository } from '../src/tasks/Repositories/tasks.repository.memory.js';
import { testDataSource } from './test-data-source.js';

/**
 * Fast API tests use the in-memory repository implementations. The production
 * modules bind PostgreSQL repositories, so both the DataSource and repository
 * tokens are replaced here to keep these tests independent of a live database.
 */
export function createTestModuleBuilder() {
  return Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(DataSource)
    .useValue(testDataSource)
    .overrideProvider(ProjectsRepository)
    .useClass(InMemoryProjectsRepository)
    .overrideProvider(TasksRepository)
    .useClass(InMemoryTasksRepository);
}
