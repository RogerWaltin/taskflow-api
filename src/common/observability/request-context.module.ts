import { Module } from '@nestjs/common';

import { RequestContextService } from './request-context.js';

@Module({
  providers: [RequestContextService],
  exports: [RequestContextService],
})
export class RequestContextModule {}
