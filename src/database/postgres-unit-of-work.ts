import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { PostgresProjectsRepository } from '../projects/repositories/projects.repository.postgres.js';
import { PostgresTasksRepository } from '../tasks/Repositories/tasks.repository.postgres.js';
import { PostgresUsersRepository } from '../users/repositories/users.repository.postgres.js';
import { UnitOfWork } from './unit-of-work.js';
import type { TransactionRepositories } from './unit-of-work.js';

@Injectable()
export class PostgresUnitOfWork extends UnitOfWork {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {
    super();
  }

  run<T>(
    work: (repositories: TransactionRepositories) => Promise<T>,
  ): Promise<T> {
    return this.dataSource.transaction((manager) =>
      work({
        projects: new PostgresProjectsRepository(manager),
        tasks: new PostgresTasksRepository(manager),
        users: new PostgresUsersRepository(manager),
      }),
    );
  }
}
