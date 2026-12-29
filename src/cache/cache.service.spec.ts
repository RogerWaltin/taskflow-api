import { describe, expect, it, vi } from 'vitest';

import { FakeCacheRedisClient } from '../../test/support/fake-cache-redis.js';
import {
  asPinoLogger,
  createFakePinoLogger,
} from '../../test/support/fake-pino-logger.js';
import type { CacheRedisClient } from '../redis/redis.types.js';
import { CacheService, jitteredTtlSeconds } from './cache.service.js';

function createService(
  client: FakeCacheRedisClient,
  options: {
    random?: () => number;
    logger?: ReturnType<typeof createFakePinoLogger>;
  } = {},
): CacheService {
  return new CacheService(
    client as unknown as CacheRedisClient,
    asPinoLogger(options.logger ?? createFakePinoLogger()),
    // Deterministic jitter: random 0 keeps the configured base TTL
    // unless a test overrides the source.
    options.random ?? (() => 0),
  );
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
      asPinoLogger(createFakePinoLogger()),
      () => 0,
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

// Phase 6 Checkpoint 3: TTL jitter, single-flight, fail-open.

describe('jitteredTtlSeconds', () => {
  it('keeps the base TTL at random 0 and extends by at most 20%', () => {
    expect(jitteredTtlSeconds(60, () => 0)).toBe(60);
    expect(jitteredTtlSeconds(60, () => 0.5)).toBe(66);
    expect(jitteredTtlSeconds(60, () => 1)).toBe(72);
    expect(jitteredTtlSeconds(60, () => 7)).toBe(72);
    expect(jitteredTtlSeconds(60, () => -3)).toBe(60);
    expect(jitteredTtlSeconds(60, () => Number.NaN)).toBe(60);
  });

  it('always lands inside [base, base + 20%]', () => {
    let seed = 42;
    const lcg = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let i = 0; i < 200; i++) {
      const ttl = jitteredTtlSeconds(45, lcg);
      expect(ttl).toBeGreaterThanOrEqual(45);
      expect(ttl).toBeLessThanOrEqual(54);
    }
  });

  it('stores the jittered TTL on a miss', async () => {
    const redis = new FakeCacheRedisClient();
    const service = createService(redis, { random: () => 0.999 });

    await service.getOrSet('stats-key', 60, async () => ({ ok: true }));

    // 60 + ceil(60 * 0.2) = 72 at the top of the jitter range.
    expect(redis.setCalls[0]?.ttlSeconds).toBe(72);
  });
});

describe('CacheService single-flight', () => {
  it('shares one loader execution across concurrent misses for the same key', async () => {
    const redis = new FakeCacheRedisClient();
    const service = createService(redis);
    let resolveLoader: ((value: { n: number }) => void) | undefined;
    const loader = vi.fn(
      () =>
        new Promise<{ n: number }>((resolve) => {
          resolveLoader = resolve;
        }),
    );

    const pending = Array.from({ length: 5 }, () =>
      service.getOrSet('hot-key', 60, loader),
    );
    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(1));
    resolveLoader?.({ n: 1 });

    const results = await Promise.all(pending);
    expect(loader).toHaveBeenCalledTimes(1);
    for (const result of results) {
      expect(result).toEqual({ value: { n: 1 }, status: 'MISS' });
    }
  });

  it('does not block concurrent misses for different keys', async () => {
    const redis = new FakeCacheRedisClient();
    const service = createService(redis);
    const resolvers = new Map<string, () => void>();
    const makeLoader = (keyName: string) =>
      vi.fn(
        () =>
          new Promise<string>((resolve) => {
            resolvers.set(keyName, () => resolve(keyName));
          }),
      );

    const first = service.getOrSet('key-a', 60, makeLoader('a'));
    const second = service.getOrSet('key-b', 60, makeLoader('b'));
    await vi.waitFor(() => {
      expect(resolvers.has('a')).toBe(true);
      expect(resolvers.has('b')).toBe(true);
    });
    resolvers.get('b')?.();
    // key-b completes while key-a is still in flight: no global lock.
    await expect(second).resolves.toEqual({ value: 'b', status: 'MISS' });
    resolvers.get('a')?.();
    await expect(first).resolves.toEqual({ value: 'a', status: 'MISS' });
  });

  it('removes the in-flight entry after failure so the next call retries', async () => {
    const redis = new FakeCacheRedisClient();
    const service = createService(redis);
    const loader = vi
      .fn()
      .mockRejectedValueOnce(new Error('database exploded'))
      .mockResolvedValueOnce({ recovered: true });

    await expect(service.getOrSet('flaky-key', 60, loader)).rejects.toThrow(
      'database exploded',
    );
    await expect(service.getOrSet('flaky-key', 60, loader)).resolves.toEqual({
      value: { recovered: true },
      status: 'MISS',
    });
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('does not store a result whose flight was invalidated mid-load', async () => {
    const redis = new FakeCacheRedisClient();
    const service = createService(redis);
    let resolveLoader: ((value: { n: number }) => void) | undefined;
    const loader = vi.fn(
      () =>
        new Promise<{ n: number }>((resolve) => {
          resolveLoader = resolve;
        }),
    );

    const pending = service.getOrSet('race-key', 60, loader);
    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(1));
    // A mutation lands (and invalidates) while the loader is running.
    await service.del('race-key');
    resolveLoader?.({ n: 1 });

    // The waiting caller still receives the loaded value …
    await expect(pending).resolves.toEqual({
      value: { n: 1 },
      status: 'MISS',
    });
    // … but it was not cached over the invalidation.
    expect(redis.peek('race-key')).toBeNull();

    // The next read recomputes and stores normally.
    loader.mockResolvedValueOnce({ n: 2 });
    await expect(service.getOrSet('race-key', 60, loader)).resolves.toEqual({
      value: { n: 2 },
      status: 'MISS',
    });
    expect(redis.peek('race-key')).toBe(JSON.stringify({ n: 2 }));
  });

  it('runs a fresh computation for the next miss after a completed flight', async () => {
    const redis = new FakeCacheRedisClient();
    const service = createService(redis);
    const loader = vi.fn().mockResolvedValue({ generation: 1 });

    await service.getOrSet('cycle-key', 60, loader);
    await service.del('cycle-key');
    loader.mockResolvedValue({ generation: 2 });

    await expect(service.getOrSet('cycle-key', 60, loader)).resolves.toEqual({
      value: { generation: 2 },
      status: 'MISS',
    });
    expect(loader).toHaveBeenCalledTimes(2);
  });
});

describe('CacheService fail-open behaviour', () => {
  it('warn-logs read failures and serves BYPASS', async () => {
    const redis = new FakeCacheRedisClient();
    const logger = createFakePinoLogger();
    const service = createService(redis, { logger });
    vi.spyOn(redis, 'get').mockRejectedValue(new Error('connect timeout'));

    const result = await service.getOrSet('down-key', 60, async () => 9);

    expect(result).toEqual({ value: 9, status: 'BYPASS' });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ cacheKey: 'down-key', operation: 'get' }),
      'cache read failed; falling back to loader',
    );
  });

  it('returns the loader value when the write fails and warn-logs it', async () => {
    const redis = new FakeCacheRedisClient();
    const logger = createFakePinoLogger();
    const service = createService(redis, { logger });
    vi.spyOn(redis, 'set').mockRejectedValue(new Error('write timeout'));

    const result = await service.getOrSet('write-key', 60, async () => 'v');

    expect(result).toEqual({ value: 'v', status: 'MISS' });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ cacheKey: 'write-key', operation: 'set' }),
      'cache write failed; entry not cached',
    );
  });

  it('recovers to HIT once Redis reads succeed again', async () => {
    const redis = new FakeCacheRedisClient();
    const service = createService(redis);
    const realGet = redis.get.bind(redis);
    vi.spyOn(redis, 'get')
      .mockRejectedValueOnce(new Error('redis down'))
      .mockImplementation((key: string) => realGet(key));

    const first = await service.getOrSet('recover-key', 60, async () => 'v1');
    expect(first).toEqual({ value: 'v1', status: 'BYPASS' });

    // The BYPASS write was still attempted; the next read is a HIT.
    const loader = vi.fn().mockResolvedValue('v2');
    const second = await service.getOrSet('recover-key', 60, loader);
    expect(second).toEqual({ value: 'v1', status: 'HIT' });
    expect(loader).not.toHaveBeenCalled();
  });
});
