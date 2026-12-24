import { Module } from '@nestjs/common';

import { RedisModule } from '../redis/redis.module.js';
import { CacheInvalidationListener } from './cache-invalidation.listener.js';
import { CacheService } from './cache.service.js';

/**
 * Cache infrastructure boundary: the only module that may consume the
 * cache Redis client. Feature services depend on `CacheService`
 * (this module's export); they never see the Redis client itself.
 */
@Module({
  imports: [RedisModule],
  providers: [CacheService, CacheInvalidationListener],
  exports: [CacheService],
})
export class CacheModule {}
