import { Inject } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';

/** Structural mirror of throttler v6's `ThrottlerStorageRecord`. */
export interface ThrottlerStorageRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

import { CACHE_REDIS_CLIENT } from '../redis/redis.constants.js';
import type { CacheRedisClient } from '../redis/redis.types.js';

/**
 * Atomic fixed-window counter executed inside Redis (one Lua script,
 * so concurrent instances cannot race the increment/block check):
 *
 * 1. If the block key exists, the tracker is blocked: return the
 *    frozen hit count and both remaining TTLs without incrementing.
 * 2. Otherwise increment the counter; the first hit anchors the
 *    window (`PEXPIRE ttl`). When hits exceed `limit`, set the block
 *    key for `blockDuration` ms.
 *
 * Keys are namespaced `throttle:` / `throttle-block:` on the *cache*
 * Redis instance: counters are disposable (they rebuild within one
 * window) and never share a keyspace with BullMQ queue data.
 *
 * Failure mode is fail-closed for throttled routes: if Redis is
 * unreachable, `increment` rejects after the client's bounded retry
 * budget and the guard surfaces an error instead of silently
 * allowing unlimited auth attempts. This is deliberate — the only
 * throttled routes in this codebase are register/login/refresh, and
 * rate limiting that quietly disables itself during an outage would
 * defeat its purpose. All other routes skip the guard entirely.
 */
const INCREMENT_SCRIPT = `
local blocked = redis.call('EXISTS', KEYS[2])
if blocked == 1 then
  local hits = tonumber(redis.call('GET', KEYS[1]) or '0')
  local ttl = redis.call('PTTL', KEYS[1])
  if ttl < 0 then ttl = tonumber(ARGV[1]) end
  return {hits, ttl, 1, redis.call('PTTL', KEYS[2])}
end
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
if hits > tonumber(ARGV[2]) and tonumber(ARGV[3]) > 0 then
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  return {hits, ttl, 1, tonumber(ARGV[3])}
end
return {hits, ttl, 0, 0}
`;

export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(
    @Inject(CACHE_REDIS_CLIENT)
    private readonly redis: CacheRedisClient,
  ) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const [totalHits, timeToExpire, isBlocked, timeToBlockExpire] =
      (await this.redis.eval(
        INCREMENT_SCRIPT,
        2,
        `throttle:${throttlerName}:${key}`,
        `throttle-block:${throttlerName}:${key}`,
        ttl,
        limit,
        blockDuration,
      )) as [number, number, number, number];

    // ThrottlerStorageRecord times are in SECONDS (the built-in
    // in-memory service ceils millisecond remainders to seconds);
    // Redis PTTL values above are milliseconds.
    const toSeconds = (ms: number): number =>
      Math.max(0, Math.ceil(Number(ms) / 1000));
    return {
      totalHits: Number(totalHits),
      timeToExpire: toSeconds(Number(timeToExpire)),
      isBlocked: Number(isBlocked) === 1,
      timeToBlockExpire: toSeconds(Number(timeToBlockExpire)),
    };
  }
}
