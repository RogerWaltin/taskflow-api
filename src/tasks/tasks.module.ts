import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module.js';
import { UnitOfWorkModule } from '../database/unit-of-work.module.js';
import { TasksController } from './tasks.controller.js';
import { TasksService } from './tasks.service.js';
import { TasksRepositoryModule } from './tasks-repository.module.js';
import { PaginationOptionsPipe } from '../common/pipes/pagination-options.pipe.js';
import { RequestContextModule } from '../common/observability/request-context.module.js';
import { UsersModule } from '../users/users.module.js';

@Module({
  imports: [
    ProjectsModule,
    TasksRepositoryModule,
    UnitOfWorkModule,
    UsersModule,
    RequestContextModule,
  ],
  controllers: [TasksController],
  providers: [TasksService, PaginationOptionsPipe],
})
export class TasksModule {}
