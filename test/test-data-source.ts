import type { DataSource } from 'typeorm';

// Module-level tests currently use in-memory repositories and do not need a
// database. Overriding the DataSource keeps them independent of a running
// PostgreSQL instance and stops Nest from instantiating the real provider when
// the application shuts down.
export const testDataSource = {
  isInitialized: false,
  manager: {},
  destroy: async () => undefined,
} as unknown as DataSource;
