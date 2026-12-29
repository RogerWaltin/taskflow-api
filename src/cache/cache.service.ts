import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import { CACHE_REDIS_CLIENT } from '../redis/redis.constants.js';
import type { CacheRedisClient } from '../redis/redis.types.js';

export type CacheStatus = 'HIT' | 'MISS' | 'BYPASS';

export interface CacheGetOrSetResult<T> {
  value: T;
  status: CacheStatus;
}

/** Injection token for the randomness source used for TTL jitter. */
export const CACHE_RANDOM_SOURCE = 'CACHE_RANDOM_SOURCE';

export type RandomSource = () => number;

/**
 * TTL jitter ratio: effective TTLs may exceed the configured base by
 * up to this fraction. Jitter only ever extends, never shortens, so
 * the configured base remains the minimum freshness bound while
 * entries written at the same moment spread their expiries.
 */
export const CACHE_TTL_JITTER_RATIO = 0.2;

/**
 * Applies bounded jitter to a base TTL: the result always lies in
 * `[base, base + ceil(base * CACHE_TTL_JITTER_RATIO)]`. Out-of-range
 * random values are clamped so a faulty source can never produce a
 * TTL outside the bounds.
 */
export function jitteredTtlSeconds(
  baseTtlSeconds: number,
  randomSource: RandomSource = Math.random,
): number {
  assertTtl(baseTtlSeconds);
  const maxJitter = Math.ceil(baseTtlSeconds * CACHE_TTL_JITTER_RATIO);
  const raw = randomSource();
  const unit = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999) : 0;
  return baseTtlSeconds + Math.floor(unit * (maxJitter + 1));
}

/**
 * Cache-aside access to the cache Redis instance. This service is the
 * only code path allowed to talk to cache Redis (curriculum C6.1);
 * callers pass a key (built by `CacheKeys`), a TTL, and a loader that
 * produces the value from the source of truth on a miss.
 *
 * Resilience (Phase 6 Checkpoint 3):
 * - **Fail-open:** a Redis read failure serves the loader value with
 *   status `BYPASS`; a write failure is logged and swallowed. Redis
 *   outages degrade to database reads, never to request failures.
 *   Each command stays bounded by the Checkpoint 1 client timeouts
 *   and retry budget, so a dead Redis cannot hang a request.
 * - **Single-flight:** concurrent misses for the same key share one
 *   in-flight loader execution (process-local — see `loadOnce`).
 * - **TTL jitter:** stored entries spread expiry by up to +20% over
 *   the configured base TTL.
 */
@Injectable()
export class CacheService {
  /**
   * In-flight loader executions by cache key. An entry exists only
   * while its loader is running and is always removed on settle, so
   * a rejected computation can never poison later calls.
   */
  private readonly inFlight = new Map<string, Promise<unknown>>();

  /**
   * Per-key invalidation counters. `del()` bumps the counter; a
   * loader flight that started before the bump must not store its
   * (now possibly stale) result over the invalidation.
   */
  private readonly invalidationEpochs = new Map<string, number>();

  constructor(
    @Inject(CACHE_REDIS_CLIENT)
    private readonly redis: CacheRedisClient,
    @InjectPinoLogger(CacheService.name)
    private readonly logger: PinoLogger,
    @Optional()
    @Inject(CACHE_RANDOM_SOURCE)
    private readonly randomSource?: RandomSource,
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
    } catch (error) {
      this.logger.warn(
        {
          cacheKey: key,
          operation: 'get',
          errorName: error instanceof Error ? error.name : 'UnknownError',
          errorMessage: error instanceof Error ? error.message : undefined,
        },
        'cache read failed; falling back to loader',
      );
      const value = await this.loadOnce(key, ttlSeconds, loader);
      return { value, status: 'BYPASS' };
    }

    if (cached !== null) {
      try {
        return { value: JSON.parse(cached) as T, status: 'HIT' };
      } catch {
        // A corrupted entry must not poison reads: fall through to the
        // loader, which overwrites it below.
      }
    }

    const value = await this.loadOnce(key, ttlSeconds, loader);
    return { value, status: 'MISS' };
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length === 0) {
      return;
    }
    for (const key of keys) {
      assertCacheKey(key);
      this.invalidationEpochs.set(
        key,
        (this.invalidationEpochs.get(key) ?? 0) + 1,
      );
    }
    await this.redis.del(...keys);
  }

  /**
   * Runs `loader` at most once per key at a time: concurrent callers
   * for the same key await the same promise (one database
   * computation, one cache write), while different keys proceed
   * fully independently. The stored promise is removed in a
   * `finally` (identity-checked) whether the loader resolves or
   * rejects, so the next call after settle always starts fresh.
   *
   * Limitation: this is process-local coordination. N application
   * instances can still run up to N concurrent computations for the
   * same key; distributed locking would be needed for cross-process
   * single-flight, which the curriculum does not require here.
   */
  private async loadOnce<T>(
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T>,
  ): Promise<T> {
    const existing = this.inFlight.get(key);
    if (existing) {
      return existing as Promise<T>;
    }

    const epochAtStart = this.invalidationEpochs.get(key) ?? 0;
    const execution = (async (): Promise<T> => {
      const value = await loader();
      // A del() during the flight invalidated this key: the loaded
      // value may predate the mutation that triggered invalidation,
      // so return it to the waiting callers but do not cache it.
      if ((this.invalidationEpochs.get(key) ?? 0) === epochAtStart) {
        await this.storeQuietly(key, ttlSeconds, value);
      }
      return value;
    })();
    this.inFlight.set(key, execution);

    try {
      return await execution;
    } finally {
      if (this.inFlight.get(key) === execution) {
        this.inFlight.delete(key);
      }
    }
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
      const effectiveTtl = jitteredTtlSeconds(
        ttlSeconds,
        this.randomSource ?? Math.random,
      );
      await this.redis.set(key, serialized, 'EX', effectiveTtl);
    } catch (error) {
      this.logger.warn(
        {
          cacheKey: key,
          operation: 'set',
          errorName: error instanceof Error ? error.name : 'UnknownError',
          errorMessage: error instanceof Error ? error.message : undefined,
        },
        'cache write failed; entry not cached',
      );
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
