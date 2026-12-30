import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { validateEnvironment } from './env.validation.js';

const baseConfig = {
  NODE_ENV: 'test',
  PORT: 3000,
  DEFAULT_PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 100,
  DATABASE_URL: 'postgresql://taskflow:taskflow@localhost:5432/taskflow',
  REDIS_URL: 'redis://localhost:6379',
  QUEUE_REDIS_URL: 'redis://localhost:6380',
  JWT_ACCESS_SECRET: 'test-only-access-secret-that-is-at-least-32-characters',
  JWT_REFRESH_SECRET: 'test-only-refresh-secret-that-is-at-least-32-characters',
};

describe('environment validation', () => {
  it('accepts postgres and postgresql connection URLs', () => {
    expect(
      validateEnvironment({
        ...baseConfig,
        DATABASE_URL: 'postgres://taskflow:taskflow@localhost:5432/taskflow',
      }).DATABASE_URL,
    ).toBe('postgres://taskflow:taskflow@localhost:5432/taskflow');

    expect(validateEnvironment(baseConfig).DATABASE_URL).toBe(
      baseConfig.DATABASE_URL,
    );
  });

  it('provides defaults for access and refresh token settings', () => {
    const config = validateEnvironment(baseConfig);

    expect(config.JWT_ACCESS_TTL_SECONDS).toBe(900);
    expect(config.JWT_REFRESH_TTL_SECONDS).toBe(604800);
    expect(config.JWT_ISSUER).toBe('taskflow');
    expect(config.JWT_AUDIENCE).toBe('taskflow-api');
  });

  it('rejects missing or short token secrets', () => {
    const withoutAccessSecret: Record<string, unknown> = { ...baseConfig };
    delete withoutAccessSecret.JWT_ACCESS_SECRET;
    expect(() => validateEnvironment(withoutAccessSecret)).toThrow(
      /JWT_ACCESS_SECRET/,
    );

    const withoutRefreshSecret: Record<string, unknown> = { ...baseConfig };
    delete withoutRefreshSecret.JWT_REFRESH_SECRET;
    expect(() => validateEnvironment(withoutRefreshSecret)).toThrow(
      /JWT_REFRESH_SECRET/,
    );

    expect(() =>
      validateEnvironment({ ...baseConfig, JWT_REFRESH_SECRET: 'too-short' }),
    ).toThrow(/JWT_REFRESH_SECRET/);
  });

  it('provides the Phase 4 auth rate-limit defaults (10 per 60 seconds)', () => {
    const config = validateEnvironment(baseConfig);

    expect(config.AUTH_RATE_LIMIT_MAX).toBe(10);
    expect(config.AUTH_RATE_LIMIT_WINDOW_SECONDS).toBe(60);
  });

  it('rejects non-positive auth rate-limit values', () => {
    expect(() =>
      validateEnvironment({ ...baseConfig, AUTH_RATE_LIMIT_MAX: 0 }),
    ).toThrow(/AUTH_RATE_LIMIT_MAX/);

    expect(() =>
      validateEnvironment({
        ...baseConfig,
        AUTH_RATE_LIMIT_WINDOW_SECONDS: 0,
      }),
    ).toThrow(/AUTH_RATE_LIMIT_WINDOW_SECONDS/);
  });

  it('requires distinct access and refresh secrets', () => {
    expect(() =>
      validateEnvironment({
        ...baseConfig,
        JWT_REFRESH_SECRET: baseConfig.JWT_ACCESS_SECRET,
      }),
    ).toThrow(/must be different/);
  });

  it('rejects a missing DATABASE_URL', () => {
    const withoutDatabaseUrl: Record<string, unknown> = { ...baseConfig };
    delete withoutDatabaseUrl.DATABASE_URL;
    expect(() => validateEnvironment(withoutDatabaseUrl)).toThrow(
      /DATABASE_URL/,
    );
  });

  it('rejects non-PostgreSQL and malformed connection URLs', () => {
    expect(() =>
      validateEnvironment({
        ...baseConfig,
        DATABASE_URL: 'mysql://taskflow:taskflow@localhost:3306/taskflow',
      }),
    ).toThrow(/DATABASE_URL: must be a valid PostgreSQL connection URL/);

    expect(() =>
      validateEnvironment({
        ...baseConfig,
        DATABASE_URL: 'not-a-connection-url',
      }),
    ).toThrow(/DATABASE_URL: must be a valid PostgreSQL connection URL/);
  });

  it('accepts redis:// and rediss:// URLs for both Redis instances', () => {
    expect(
      validateEnvironment({
        ...baseConfig,
        REDIS_URL: 'rediss://cache.example.com:6380',
        QUEUE_REDIS_URL: 'rediss://queue.example.com:6380',
      }).REDIS_URL,
    ).toBe('rediss://cache.example.com:6380');

    expect(validateEnvironment(baseConfig).QUEUE_REDIS_URL).toBe(
      'redis://localhost:6380',
    );
  });

  it('rejects a missing REDIS_URL', () => {
    const withoutRedisUrl: Record<string, unknown> = { ...baseConfig };
    delete withoutRedisUrl.REDIS_URL;
    expect(() => validateEnvironment(withoutRedisUrl)).toThrow(/REDIS_URL/);
  });

  it('rejects a missing QUEUE_REDIS_URL', () => {
    const withoutQueueRedisUrl: Record<string, unknown> = { ...baseConfig };
    delete withoutQueueRedisUrl.QUEUE_REDIS_URL;
    expect(() => validateEnvironment(withoutQueueRedisUrl)).toThrow(
      /QUEUE_REDIS_URL/,
    );
  });

  it('rejects non-Redis protocols and malformed Redis URLs', () => {
    expect(() =>
      validateEnvironment({
        ...baseConfig,
        REDIS_URL: 'http://localhost:6379',
      }),
    ).toThrow(/REDIS_URL: must be a valid Redis connection URL/);

    expect(() =>
      validateEnvironment({ ...baseConfig, REDIS_URL: 'not-a-url' }),
    ).toThrow(/REDIS_URL: must be a valid Redis connection URL/);

    expect(() =>
      validateEnvironment({ ...baseConfig, REDIS_URL: 'redis://' }),
    ).toThrow(/REDIS_URL: must be a valid Redis connection URL/);

    expect(() =>
      validateEnvironment({
        ...baseConfig,
        QUEUE_REDIS_URL: 'postgres://localhost:6380/queue',
      }),
    ).toThrow(/QUEUE_REDIS_URL: must be a valid Redis connection URL/);

    expect(() =>
      validateEnvironment({
        ...baseConfig,
        QUEUE_REDIS_URL: 'not-a-url',
      }),
    ).toThrow(/QUEUE_REDIS_URL: must be a valid Redis connection URL/);
  });

  it('provides the Phase 6 Redis defaults and rejects values below the minimum', () => {
    const config = validateEnvironment(baseConfig);

    expect(config.CACHE_TTL_SECONDS).toBe(60);
    expect(config.QUEUE_ATTEMPTS).toBe(5);
    expect(config.QUEUE_BACKOFF_MS).toBe(2000);

    expect(() =>
      validateEnvironment({ ...baseConfig, CACHE_TTL_SECONDS: 0 }),
    ).toThrow(/CACHE_TTL_SECONDS/);

    expect(() =>
      validateEnvironment({ ...baseConfig, QUEUE_ATTEMPTS: 0 }),
    ).toThrow(/QUEUE_ATTEMPTS/);

    expect(() =>
      validateEnvironment({ ...baseConfig, QUEUE_BACKOFF_MS: 0 }),
    ).toThrow(/QUEUE_BACKOFF_MS/);
  });

  it('validates Swagger exposure and graceful-shutdown settings', () => {
    expect(validateEnvironment(baseConfig).SWAGGER_ENABLED).toBe(false);
    expect(validateEnvironment(baseConfig).SHUTDOWN_GRACE_MS).toBe(10_000);
    expect(
      validateEnvironment({
        ...baseConfig,
        SWAGGER_ENABLED: 'true',
        SHUTDOWN_GRACE_MS: '15000',
      }).SWAGGER_ENABLED,
    ).toBe(true);
    expect(
      validateEnvironment({
        ...baseConfig,
        SWAGGER_ENABLED: 'false',
        SHUTDOWN_GRACE_MS: '15000',
      }).SHUTDOWN_GRACE_MS,
    ).toBe(15_000);
    expect(() =>
      validateEnvironment({ ...baseConfig, SWAGGER_ENABLED: 'yes' }),
    ).toThrow(/SWAGGER_ENABLED/);
    expect(() =>
      validateEnvironment({ ...baseConfig, SHUTDOWN_GRACE_MS: 999 }),
    ).toThrow(/SHUTDOWN_GRACE_MS/);
  });

  it('does not echo database credentials or token secrets in validation errors', () => {
    let message = '';

    try {
      validateEnvironment({
        ...baseConfig,
        DATABASE_URL: 'mysql://taskflow:super-secret@localhost/taskflow',
        REDIS_URL: 'http://user:redis-super-secret@localhost:6379',
        JWT_ACCESS_SECRET: 'this-is-a-secret-that-should-never-be-printed',
        JWT_REFRESH_SECRET:
          'this-is-another-secret-that-should-never-be-printed',
      });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toMatch(/DATABASE_URL/);
    expect(message).toMatch(/REDIS_URL/);
    expect(message).not.toContain('redis-super-secret');
    expect(message).not.toContain('super-secret');
    expect(message).not.toContain(
      'this-is-a-secret-that-should-never-be-printed',
    );
    expect(message).not.toContain(
      'this-is-another-secret-that-should-never-be-printed',
    );
  });
});
