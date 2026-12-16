// Module-level tests import AppModule, whose configuration validation now
// requires database and access-token settings. Tests use a stubbed DataSource
// and do not open a real connection, so placeholders are sufficient here.
process.env.DATABASE_URL ??=
  'postgresql://taskflow:taskflow@localhost:5433/taskflow';
process.env.JWT_ACCESS_SECRET ??=
  'test-only-access-secret-that-is-at-least-32-characters';
