import { Module } from '@nestjs/common';

import { PostgresUsersRepository } from './repositories/users.repository.postgres.js';
import { UsersRepository } from './repositories/users.repository.js';

/**
 * Persistence-only binding for `UsersRepository`, split out of
 * `UsersModule` (mirroring `TasksRepositoryModule`) so consumers
 * that only need the repository — e.g. the notifications processor —
 * do not drag in the auth HTTP surface.
 */
@Module({
  providers: [
    {
      provide: UsersRepository,
      useClass: PostgresUsersRepository,
    },
  ],
  exports: [UsersRepository],
})
export class UsersRepositoryModule {}
