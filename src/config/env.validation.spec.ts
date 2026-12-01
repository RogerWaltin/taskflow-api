import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { validateEnvironment } from './env.validation.js';

const baseConfig = {
  NODE_ENV: 'test',
  PORT: 3000,
  DEFAULT_PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 100,
  DATABASE_URL: 'postgresql://taskflow:taskflow@localhost:5432/taskflow',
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

  it('does not echo database credentials in validation errors', () => {
    let message = '';

    try {
      validateEnvironment({
        ...baseConfig,
        DATABASE_URL: 'mysql://taskflow:super-secret@localhost/taskflow',
      });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toMatch(/DATABASE_URL/);
    expect(message).not.toContain('super-secret');
  });
});
