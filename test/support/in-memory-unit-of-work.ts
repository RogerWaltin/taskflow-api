import { Inject, Injectable } from '@nestjs/common';

import { UnitOfWork } from '../../src/database/unit-of-work.js';
import type { TransactionRepositories } from '../../src/database/unit-of-work.js';
import { ProjectsRepository } from '../../src/projects/repositories/projects.repository.js';
import { TasksRepository } from '../../src/tasks/Repositories/tasks.repository.js';
import { UsersRepository } from '../../src/users/repositories/users.repository.js';

@Injectable()
export class InMemoryUnitOfWork extends UnitOfWork {
  constructor(
    @Inject(ProjectsRepository)
    private readonly projects: ProjectsRepository,
    @Inject(TasksRepository)
    private readonly tasks: TasksRepository,
    @Inject(UsersRepository)
    private readonly users: UsersRepository,
  ) {
    super();
  }

  run<T>(
    work: (repositories: TransactionRepositories) => Promise<T>,
  ): Promise<T> {
    return work({
      projects: this.projects,
      tasks: this.tasks,
      users: this.users,
    });
  }
}
