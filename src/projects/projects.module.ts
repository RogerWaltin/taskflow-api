import { Module } from '@nestjs/common';
import { ProjectsController } from './projects.controller.js';
import { ProjectsService } from './projects.service.js';
import { ProjectsRepository } from './repositories/projects.repository.js';
import { PostgresProjectsRepository } from './repositories/projects.repository.postgres.js';
import { TasksRepositoryModule } from '../tasks/tasks-repository.module.js';
import { PaginationOptionsPipe } from '../common/pipes/pagination-options.pipe.js';

@Module({
  imports: [TasksRepositoryModule],
  controllers: [ProjectsController],
  providers: [
    ProjectsService,
    PaginationOptionsPipe,
    {
      provide: ProjectsRepository,
      useClass: PostgresProjectsRepository,
    },
  ],
  exports: [ProjectsService],
})
export class ProjectsModule {}
