// Module-level tests import AppModule, whose configuration validation now
// requires database and token-signing settings. Tests use a stubbed DataSource
// and do not open a real connection, so placeholders are sufficient here.
process.env.DATABASE_URL ??=
  'postgresql://taskflow:taskflow@localhost:5433/taskflow';
// Redis clients are lazy (no socket until a command runs), so these
// placeholders satisfy validation without requiring a Redis server.
process.env.REDIS_URL ??= 'redis://localhost:6379';
process.env.QUEUE_REDIS_URL ??= 'redis://localhost:6380';
process.env.JWT_ACCESS_SECRET ??=
  'test-only-access-secret-that-is-at-least-32-characters';
process.env.JWT_REFRESH_SECRET ??=
  'test-only-refresh-secret-that-is-at-least-32-characters';
// Keep test output readable; individual suites may override before imports.
process.env.LOG_LEVEL ??= 'silent';
