import { Module } from '@nestjs/common';
import { TasksRepository } from './Repositories/tasks.repository.js';
import { PostgresTasksRepository } from './Repositories/tasks.repository.postgres.js';

@Module({
  providers: [
    {
      provide: TasksRepository,
      useClass: PostgresTasksRepository,
    },
  ],
  exports: [TasksRepository],
})
export class TasksRepositoryModule {}
