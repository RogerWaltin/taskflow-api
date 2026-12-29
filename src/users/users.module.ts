import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { UnitOfWorkModule } from '../database/unit-of-work.module.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';
import { UsersRepositoryModule } from './users-repository.module.js';

@Module({
  imports: [AuthModule, UnitOfWorkModule, UsersRepositoryModule],
  controllers: [UsersController],
  providers: [UsersService],
  // TasksService checks that an assignee belongs to the caller's
  // organization through this repository (Phase 5, 422 rule).
  exports: [UsersRepositoryModule],
})
export class UsersModule {}
