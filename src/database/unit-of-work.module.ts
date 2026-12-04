import { Module } from '@nestjs/common';

import { PostgresUnitOfWork } from './postgres-unit-of-work.js';
import { UnitOfWork } from './unit-of-work.js';

@Module({
  providers: [
    {
      provide: UnitOfWork,
      useClass: PostgresUnitOfWork,
    },
  ],
  exports: [UnitOfWork],
})
export class UnitOfWorkModule {}
