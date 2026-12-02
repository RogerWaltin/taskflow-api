import { describe, expect, it } from 'vitest';

import { assertSafeTestDatabaseUrl } from './support/safe-test-database.js';

const APPLICATION_URL =
  'postgresql://taskflow:taskflow@localhost:5433/taskflow';

describe('assertSafeTestDatabaseUrl', () => {
  it('accepts a separate database with a test name segment', () => {
    expect(
      assertSafeTestDatabaseUrl(
        'postgresql://taskflow:taskflow@localhost:5433/taskflow_test',
        APPLICATION_URL,
      ),
    ).toMatchObject({
      databaseName: 'taskflow_test',
    });
  });

  it('accepts dash-separated test database names', () => {
    expect(
      assertSafeTestDatabaseUrl(
        'postgresql://taskflow:taskflow@localhost:5433/taskflow-test',
        APPLICATION_URL,
      ).databaseName,
    ).toBe('taskflow-test');
  });

  it('rejects a missing URL', () => {
    expect(() => assertSafeTestDatabaseUrl(undefined, APPLICATION_URL)).toThrow(
      /DATABASE_TEST_URL must be set/,
    );
  });

  it('rejects a malformed URL', () => {
    expect(() =>
      assertSafeTestDatabaseUrl('not-a-url', APPLICATION_URL),
    ).toThrow(/not a valid URL/);
  });

  it('rejects non-PostgreSQL URLs', () => {
    expect(() =>
      assertSafeTestDatabaseUrl(
        'mysql://taskflow:taskflow@localhost:3306/taskflow_test',
        APPLICATION_URL,
      ),
    ).toThrow(/postgres:\/\//);
  });

  it('rejects a URL without a database name', () => {
    expect(() =>
      assertSafeTestDatabaseUrl(
        'postgresql://taskflow:taskflow@localhost:5433/',
        APPLICATION_URL,
      ),
    ).toThrow(/must include a database name/);
  });

  it.each(['taskflow', 'taskflowers', 'mytestdata', 'contest'])(
    'rejects a database name without a test segment: %s',
    (databaseName) => {
      expect(() =>
        assertSafeTestDatabaseUrl(
          `postgresql://taskflow:taskflow@localhost:5433/${databaseName}`,
          APPLICATION_URL,
        ),
      ).toThrow(/standalone "test" segment/);
    },
  );

  it('rejects the application database even if its name looks like a test database', () => {
    expect(() =>
      assertSafeTestDatabaseUrl(
        'postgresql://taskflow:taskflow@localhost:5433/taskflow_test',
        'postgresql://taskflow:taskflow@localhost:5433/taskflow_test',
      ),
    ).toThrow(/must not point at the same database/);
  });

  it('compares databases by host and name, not credentials', () => {
    expect(() =>
      assertSafeTestDatabaseUrl(
        'postgresql://other:secret@localhost:5433/taskflow_test',
        'postgresql://taskflow:taskflow@localhost:5433/taskflow_test',
      ),
    ).toThrow(/must not point at the same database/);
  });
});
