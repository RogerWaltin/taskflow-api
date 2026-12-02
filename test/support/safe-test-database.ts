const TEST_DATABASE_NAME_PATTERN = /(?:^|[_-])test(?:$|[_-])/i;

export interface SafeTestDatabase {
  url: string;
  databaseName: string;
}

/**
 * Guard destructive integration tests against accidentally pointing at a
 * development or production database. The database name must contain a
 * standalone "test" segment (for example `taskflow_test` or `taskflow-test`),
 * and it must not be the same database as the application URL.
 */
export function assertSafeTestDatabaseUrl(
  rawUrl: string | undefined,
  applicationUrl = process.env.DATABASE_URL,
): SafeTestDatabase {
  if (!rawUrl) {
    throw new Error(
      'DATABASE_TEST_URL must be set to run destructive schema integration tests.',
    );
  }

  let url: URL;

  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('DATABASE_TEST_URL is not a valid URL.');
  }

  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new Error('DATABASE_TEST_URL must use the postgres:// protocol.');
  }

  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ''));

  if (!databaseName) {
    throw new Error('DATABASE_TEST_URL must include a database name.');
  }

  if (!TEST_DATABASE_NAME_PATTERN.test(databaseName)) {
    throw new Error(
      `Refusing to run destructive schema tests against "${databaseName}". ` +
        'The database name must contain a standalone "test" segment, such as taskflow_test.',
    );
  }

  if (applicationUrl) {
    const application = new URL(applicationUrl);

    if (
      application.host === url.host &&
      decodeURIComponent(application.pathname) ===
        decodeURIComponent(url.pathname)
    ) {
      throw new Error(
        'DATABASE_TEST_URL must not point at the same database as DATABASE_URL.',
      );
    }
  }

  return { url: url.toString(), databaseName };
}
