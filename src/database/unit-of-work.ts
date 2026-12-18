import type { ProjectsRepository } from '../projects/repositories/projects.repository.js';
import type { TasksRepository } from '../tasks/Repositories/tasks.repository.js';
import type { UsersRepository } from '../users/repositories/users.repository.js';

export interface TransactionRepositories {
  readonly projects: ProjectsRepository;
  readonly tasks: TasksRepository;
  readonly users: UsersRepository;
}

/**
 * Runs work inside one database transaction. The callback receives repository
 * instances bound to that transaction, so every operation either commits
 * together or rolls back together.
 */
export abstract class UnitOfWork {
  abstract run<T>(
    work: (repositories: TransactionRepositories) => Promise<T>,
  ): Promise<T>;
}
