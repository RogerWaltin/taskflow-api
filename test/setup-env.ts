// Module-level tests import AppModule, whose configuration validation now
// requires DATABASE_URL. The tests use a stubbed DataSource and do not open a
// real connection, so a local placeholder is sufficient here.
process.env.DATABASE_URL ??=
  'postgresql://taskflow:taskflow@localhost:5433/taskflow_test';
