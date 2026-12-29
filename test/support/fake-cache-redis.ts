import { EventEmitter } from 'node:events';

interface FakeEntry {
  value: string;
  expiresAt: number | null;
}

export interface FakeSetCall {
  key: string;
  value: string;
  mode: string | undefined;
  ttlSeconds: number | undefined;
}

/**
 * In-memory stand-in for the cache Redis client used by fast tests.
 * Implements only the commands `CacheService` issues (`GET`, `SET`
 * with `EX`, `DEL`) and honours TTL expiry against the real clock, so
 * cache behaviour is exercised without a Redis server. Set calls are
 * recorded for assertions about the requested TTL.
 */
export class FakeCacheRedisClient extends EventEmitter {
  readonly setCalls: FakeSetCall[] = [];
  private readonly entries = new Map<string, FakeEntry>();

  async get(key: string): Promise<string | null> {
    const entry = this.entries.get(key);
    if (!entry) {
      return null;
    }
    if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(
    key: string,
    value: string,
    mode?: string,
    ttlSeconds?: number,
  ): Promise<'OK'> {
    this.setCalls.push({ key, value, mode, ttlSeconds });
    this.entries.set(key, {
      value,
      expiresAt:
        mode === 'EX' && ttlSeconds !== undefined
          ? Date.now() + ttlSeconds * 1000
          : null,
    });
    return 'OK';
  }

  /**
   * Mirror of the throttler Lua script semantics (same two-key
   * protocol the real adapter runs in Redis): blocked → frozen
   * counts; otherwise increment, anchor the window on first hit,
   * and block once hits exceed the limit. Only the throttler
   * script's argument shape is supported.
   */
  async eval(
    _script: string,
    _numKeys: number,
    counterKey: string,
    blockKey: string,
    ttlMs: number,
    limit: number,
    blockDurationMs: number,
  ): Promise<[number, number, number, number]> {
    const read = (key: string): string | null => {
      const entry = this.entries.get(key);
      if (!entry) return null;
      if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
        this.entries.delete(key);
        return null;
      }
      return entry.value;
    };
    const remaining = (key: string, fallback: number): number => {
      const entry = this.entries.get(key);
      if (!entry || entry.expiresAt === null) return fallback;
      return Math.max(0, entry.expiresAt - Date.now());
    };

    if (read(blockKey) !== null) {
      return [
        Number(read(counterKey) ?? '0'),
        remaining(counterKey, ttlMs),
        1,
        remaining(blockKey, blockDurationMs),
      ];
    }

    const hits = Number(read(counterKey) ?? '0') + 1;
    if (hits === 1 || read(counterKey) === null) {
      this.entries.set(counterKey, {
        value: String(hits),
        expiresAt: Date.now() + Number(ttlMs),
      });
    } else {
      const existing = this.entries.get(counterKey);
      if (existing) existing.value = String(hits);
    }
    const ttlRemaining = remaining(counterKey, Number(ttlMs));

    if (hits > Number(limit) && Number(blockDurationMs) > 0) {
      this.entries.set(blockKey, {
        value: '1',
        expiresAt: Date.now() + Number(blockDurationMs),
      });
      return [hits, ttlRemaining, 1, Number(blockDurationMs)];
    }
    return [hits, ttlRemaining, 0, 0];
  }

  async del(...keys: string[]): Promise<number> {
    let removed = 0;
    for (const key of keys) {
      if (this.entries.delete(key)) {
        removed += 1;
      }
    }
    return removed;
  }

  /** Test helper: seed a raw entry as if another process wrote it. */
  seed(key: string, value: string): void {
    this.entries.set(key, { value, expiresAt: null });
  }

  /** Test helper: raw stored value, ignoring expiry. */
  peek(key: string): string | null {
    return this.entries.get(key)?.value ?? null;
  }
}
