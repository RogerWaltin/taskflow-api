import { Inject, Injectable } from '@nestjs/common';

import { CACHE_REDIS_CLIENT } from '../redis/redis.constants.js';
import type { CacheRedisClient } from '../redis/redis.types.js';

export type CacheStatus = 'HIT' | 'MISS' | 'BYPASS';

export interface CacheGetOrSetResult<T> {
  value: T;
  status: CacheStatus;
}

/**
 * Cache-aside access to the cache Redis instance. This service is the
 * only code path allowed to talk to cache Redis (curriculum C6.1);
 * callers pass a key (built by `CacheKeys`), a TTL, and a loader that
 * produces the value from the source of truth on a miss.
 *
 * Checkpoint 2 scope: hit/miss behaviour and a minimal `BYPASS` when
 * Redis cannot be read. Comprehensive failure handling, timeouts,
 * single-flight, jitter, and invalidation belong to Checkpoint 3.
 */
@Injectable()
export class CacheService {
  constructor(
    @Inject(CACHE_REDIS_CLIENT)
    private readonly redis: CacheRedisClient,
  ) {}

  async getOrSet<T>(
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T>,
  ): Promise<CacheGetOrSetResult<T>> {
    assertCacheKey(key);
    assertTtl(ttlSeconds);

    let cached: string | null;
    try {
      cached = await this.redis.get(key);
    } catch {
      // Redis is unreadable: serve the value straight from the loader
      // and report BYPASS instead of failing the request. A later
      // checkpoint broadens this into full fail-open handling.
      return this.loadAndReport(key, ttlSeconds, loader, 'BYPASS');
    }

    if (cached !== null) {
      try {
        return { value: JSON.parse(cached) as T, status: 'HIT' };
      } catch {
        // A corrupted entry must not poison reads: fall through to the
        // loader, which overwrites it below.
      }
    }

    return this.loadAndReport(key, ttlSeconds, loader, 'MISS');
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length === 0) {
      return;
    }
    for (const key of keys) {
      assertCacheKey(key);
    }
    await this.redis.del(...keys);
  }

  private async loadAndReport<T>(
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T>,
    status: CacheStatus,
  ): Promise<CacheGetOrSetResult<T>> {
    const value = await loader();
    await this.storeQuietly(key, ttlSeconds, value);
    return { value, status };
  }

  private async storeQuietly<T>(
    key: string,
    ttlSeconds: number,
    value: T,
  ): Promise<void> {
    if (value === undefined) {
      return;
    }
    const serialized = JSON.stringify(value);
    if (serialized === undefined) {
      return;
    }
    try {
      await this.redis.set(key, serialized, 'EX', ttlSeconds);
    } catch {
      // The loaded value is still returned to the caller; a failed
      // write only means the next read is a miss again.
    }
  }
}

function assertCacheKey(key: string): void {
  if (typeof key !== 'string' || key.length === 0) {
    throw new RangeError('Cache key must not be empty');
  }
}

function assertTtl(ttlSeconds: number): void {
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1) {
    throw new RangeError(
      `Cache TTL must be a positive integer number of seconds (received ${String(ttlSeconds)})`,
    );
  }
}
