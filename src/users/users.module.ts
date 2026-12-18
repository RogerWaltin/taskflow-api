import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { UnitOfWorkModule } from '../database/unit-of-work.module.js';
import { PostgresUsersRepository } from './repositories/users.repository.postgres.js';
import { UsersRepository } from './repositories/users.repository.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [AuthModule, UnitOfWorkModule],
  controllers: [UsersController],
  providers: [
    UsersService,
    {
      provide: UsersRepository,
      useClass: PostgresUsersRepository,
    },
  ],
})
export class UsersModule {}
