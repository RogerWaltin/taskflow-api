// Module-level tests import AppModule, whose configuration validation now
// requires database and token-signing settings. Tests use a stubbed DataSource
// and do not open a real connection, so placeholders are sufficient here.
process.env.DATABASE_URL ??=
  'postgresql://taskflow:taskflow@localhost:5433/taskflow';
process.env.JWT_ACCESS_SECRET ??=
  'test-only-access-secret-that-is-at-least-32-characters';
process.env.JWT_REFRESH_SECRET ??=
  'test-only-refresh-secret-that-is-at-least-32-characters';
// Keep test output readable; individual suites may override before imports.
process.env.LOG_LEVEL ??= 'silent';
