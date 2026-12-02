import 'reflect-metadata';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { describe, expect, it } from 'vitest';

import { validateEnvironment } from '../src/config/env.validation.js';
import { DatabaseModule } from '../src/database/database.module.js';

const databaseTestUrl = process.env.DATABASE_TEST_URL;

// This test needs a real PostgreSQL instance. It is skipped unless
// DATABASE_TEST_URL is provided explicitly:
//
//   docker compose up -d
//   $env:DATABASE_TEST_URL='postgresql://taskflow:taskflow@localhost:5433/taskflow'
//   npm test -- test/database.integration.spec.ts
describe.skipIf(!databaseTestUrl)('database connection lifecycle', () => {
  it('opens a PostgreSQL connection, runs a query, and closes it', async () => {
    const previousDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = databaseTestUrl;

    try {
      const module = await Test.createTestingModule({
        imports: [
          ConfigModule.forRoot({
            isGlobal: true,
            ignoreEnvFile: true,
            validate: validateEnvironment,
          }),
          DatabaseModule,
        ],
      }).compile();

      const dataSource = module.get(DataSource);

      try {
        expect(dataSource.isInitialized).toBe(true);

        const rows = await dataSource.query<{ ok: number }[]>('SELECT 1 AS ok');
        expect(rows).toEqual([{ ok: 1 }]);
      } finally {
        await module.close();
      }

      expect(dataSource.isInitialized).toBe(false);
    } finally {
      if (previousDatabaseUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = previousDatabaseUrl;
      }
    }
  });
});
