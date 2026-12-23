import { describe, expect, it, vi } from 'vitest';

import { FakeCacheRedisClient } from '../../test/support/fake-cache-redis.js';
import type { CacheRedisClient } from '../redis/redis.types.js';
import { CacheService } from './cache.service.js';

function createService(client: FakeCacheRedisClient): CacheService {
  return new CacheService(client as unknown as CacheRedisClient);
}

describe('CacheService.getOrSet', () => {
  it('executes the loader on a miss and stores the result with the requested TTL', async () => {
    const redis = new FakeCacheRedisClient();
    const service = createService(redis);
    const loader = vi.fn().mockResolvedValue({ totalTasks: 3 });

    const result = await service.getOrSet('stats-key', 42, loader);

    expect(result).toEqual({ value: { totalTasks: 3 }, status: 'MISS' });
    expect(loader).toHaveBeenCalledTimes(1);
    expect(redis.setCalls).toEqual([
      {
        key: 'stats-key',
        value: JSON.stringify({ totalTasks: 3 }),
        mode: 'EX',
        ttlSeconds: 42,
      },
    ]);
    expect(redis.peek('stats-key')).toBe(JSON.stringify({ totalTasks: 3 }));
  });

  it('returns the cached value on a hit without executing the loader', async () => {
    const redis = new FakeCacheRedisClient();
    redis.seed('stats-key', JSON.stringify({ totalTasks: 7 }));
    const service = createService(redis);
    const loader = vi.fn().mockResolvedValue({ totalTasks: 99 });

    const result = await service.getOrSet('stats-key', 60, loader);

    expect(result).toEqual({ value: { totalTasks: 7 }, status: 'HIT' });
    expect(loader).not.toHaveBeenCalled();
  });

  it('round-trips generic values through the cache', async () => {
    const redis = new FakeCacheRedisClient();
    const service = createService(redis);

    await expect(
      service.getOrSet('number-key', 60, async () => 42),
    ).resolves.toEqual({ value: 42, status: 'MISS' });
    await expect(
      service.getOrSet('number-key', 60, async () => 0),
    ).resolves.toEqual({ value: 42, status: 'HIT' });

    await expect(
      service.getOrSet('array-key', 60, async () => ['a', 'b']),
    ).resolves.toEqual({ value: ['a', 'b'], status: 'MISS' });
    await expect(
      service.getOrSet('array-key', 60, async () => [] as string[]),
    ).resolves.toEqual({ value: ['a', 'b'], status: 'HIT' });

    await expect(
      service.getOrSet('string-key', 60, async () => 'hello'),
    ).resolves.toEqual({ value: 'hello', status: 'MISS' });
    await expect(
      service.getOrSet('string-key', 60, async () => 'other'),
    ).resolves.toEqual({ value: 'hello', status: 'HIT' });
  });

  it('treats a corrupted stored entry as a miss and overwrites it', async () => {
    const redis = new FakeCacheRedisClient();
    redis.seed('stats-key', 'not-json{');
    const service = createService(redis);
    const loader = vi.fn().mockResolvedValue({ ok: true });

    const result = await service.getOrSet('stats-key', 60, loader);

    expect(result).toEqual({ value: { ok: true }, status: 'MISS' });
    expect(loader).toHaveBeenCalledTimes(1);
    expect(redis.peek('stats-key')).toBe(JSON.stringify({ ok: true }));
  });

  it('reports BYPASS with the loader value when Redis cannot be read', async () => {
    const failingRedis = {
      get: vi.fn().mockRejectedValue(new Error('connect ECONNREFUSED')),
      set: vi.fn().mockResolvedValue('OK'),
      del: vi.fn().mockResolvedValue(0),
    };
    const service = new CacheService(
      failingRedis as unknown as CacheRedisClient,
    );
    const loader = vi.fn().mockResolvedValue({ from: 'loader' });

    const result = await service.getOrSet('stats-key', 60, loader);

    expect(result).toEqual({ value: { from: 'loader' }, status: 'BYPASS' });
    expect(loader).toHaveBeenCalledTimes(1);
    // The write is still attempted on a best-effort basis.
    expect(failingRedis.set).toHaveBeenCalledWith(
      'stats-key',
      JSON.stringify({ from: 'loader' }),
      'EX',
      60,
    );
  });

  it('does not cache an undefined loader result', async () => {
    const redis = new FakeCacheRedisClient();
    const service = createService(redis);
    const loader = vi.fn().mockResolvedValue(undefined);

    const result = await service.getOrSet('maybe-key', 60, loader);

    expect(result.status).toBe('MISS');
    expect(result.value).toBeUndefined();
    expect(redis.setCalls).toHaveLength(0);
    expect(redis.peek('maybe-key')).toBeNull();
  });

  it.each([0, -1, 1.5, Number.NaN])(
    'rejects invalid TTL %s without executing the loader',
    async (ttlSeconds) => {
      const redis = new FakeCacheRedisClient();
      const service = createService(redis);
      const loader = vi.fn().mockResolvedValue({ ok: true });

      await expect(
        service.getOrSet('stats-key', ttlSeconds, loader),
      ).rejects.toThrow(RangeError);
      expect(loader).not.toHaveBeenCalled();
      expect(redis.setCalls).toHaveLength(0);
    },
  );

  it('rejects an empty cache key', async () => {
    const service = createService(new FakeCacheRedisClient());
    await expect(
      service.getOrSet('', 60, async () => ({ ok: true })),
    ).rejects.toThrow(RangeError);
  });
});

describe('CacheService.del', () => {
  it('deletes multiple keys at once', async () => {
    const redis = new FakeCacheRedisClient();
    redis.seed('key-a', '1');
    redis.seed('key-b', '2');
    redis.seed('key-c', '3');
    const service = createService(redis);

    await service.del('key-a', 'key-b');

    expect(redis.peek('key-a')).toBeNull();
    expect(redis.peek('key-b')).toBeNull();
    expect(redis.peek('key-c')).toBe('3');
  });

  it('is a no-op without keys', async () => {
    const service = createService(new FakeCacheRedisClient());
    await expect(service.del()).resolves.toBeUndefined();
  });
});
