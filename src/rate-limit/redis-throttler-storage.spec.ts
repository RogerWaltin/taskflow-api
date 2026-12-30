import { describe, expect, it } from 'vitest';

import { FakeCacheRedisClient } from '../../test/support/fake-cache-redis.js';
import type { CacheRedisClient } from '../redis/redis.types.js';
import { RedisThrottlerStorage } from './redis-throttler-storage.js';

function storageOver(redis: FakeCacheRedisClient): RedisThrottlerStorage {
  return new RedisThrottlerStorage(redis as unknown as CacheRedisClient);
}

describe('RedisThrottlerStorage', () => {
  it('counts hits within the window and reports no block at the limit', async () => {
    const storage = storageOver(new FakeCacheRedisClient());

    const first = await storage.increment(
      'login:1.2.3.4',
      60_000,
      3,
      60_000,
      'default',
    );
    const second = await storage.increment(
      'login:1.2.3.4',
      60_000,
      3,
      60_000,
      'default',
    );
    const third = await storage.increment(
      'login:1.2.3.4',
      60_000,
      3,
      60_000,
      'default',
    );

    expect(first?.totalHits).toBe(1);
    expect(first?.isBlocked).toBe(false);
    expect(second?.totalHits).toBe(2);
    expect(third?.totalHits).toBe(3);
    expect(third?.isBlocked).toBe(false);
    expect(third?.timeToExpire).toBeGreaterThan(0);
    // Record times are seconds in throttler v6.
    expect(third?.timeToExpire).toBeLessThanOrEqual(60);
  });

  it('blocks once hits exceed the limit and freezes the count while blocked', async () => {
    const storage = storageOver(new FakeCacheRedisClient());

    await storage.increment('k', 60_000, 2, 30_000, 'default');
    await storage.increment('k', 60_000, 2, 30_000, 'default');
    const blocked = await storage.increment('k', 60_000, 2, 30_000, 'default');
    const stillBlocked = await storage.increment(
      'k',
      60_000,
      2,
      30_000,
      'default',
    );

    expect(blocked?.totalHits).toBe(3);
    expect(blocked?.isBlocked).toBe(true);
    expect(blocked?.timeToBlockExpire).toBeGreaterThan(0);
    expect(blocked?.timeToBlockExpire).toBeLessThanOrEqual(30);
    // Blocked hits are not counted further.
    expect(stillBlocked?.totalHits).toBe(3);
    expect(stillBlocked?.isBlocked).toBe(true);
  });

  it('shares state across storage instances over the same Redis (distributed)', async () => {
    const sharedRedis = new FakeCacheRedisClient();
    const instanceA = storageOver(sharedRedis);
    const instanceB = storageOver(sharedRedis);

    await instanceA.increment('login:9.9.9.9', 60_000, 2, 60_000, 'default');
    await instanceA.increment('login:9.9.9.9', 60_000, 2, 60_000, 'default');
    // Instance B never saw instance A's requests in memory, yet the
    // shared Redis counter pushes it over the limit.
    const fromB = await instanceB.increment(
      'login:9.9.9.9',
      60_000,
      2,
      60_000,
      'default',
    );

    expect(fromB?.totalHits).toBe(3);
    expect(fromB?.isBlocked).toBe(true);
  });

  it('keys counters by tracker and throttler name', async () => {
    const storage = storageOver(new FakeCacheRedisClient());

    await storage.increment('ip-a', 60_000, 10, 60_000, 'default');
    const otherTracker = await storage.increment(
      'ip-b',
      60_000,
      10,
      60_000,
      'default',
    );
    const otherThrottler = await storage.increment(
      'ip-a',
      60_000,
      10,
      60_000,
      'strict',
    );

    expect(otherTracker?.totalHits).toBe(1);
    expect(otherThrottler?.totalHits).toBe(1);
  });

  it('rejects when Redis fails (fail-closed for throttled routes)', async () => {
    const redis = new FakeCacheRedisClient();
    redis.eval = async () => {
      throw new Error('Connection is closed');
    };

    await expect(
      storageOver(redis).increment('k', 1000, 1, 1000, 'default'),
    ).rejects.toThrow('Connection is closed');
  });
});
