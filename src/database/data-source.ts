import 'reflect-metadata';
import { DataSource } from 'typeorm';

import { databaseEntities } from './entities/index.js';
import { InitialSchema1764585600000 } from './migrations/1764585600000-InitialSchema.js';

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error(
    'DATABASE_URL must be set before running database CLI commands.',
  );
}

// Used by the TypeORM CLI and the seed script. The Nest application keeps its
// own DataSource in DatabaseModule; both read the same validated URL.
export const AppDataSource = new DataSource({
  type: 'postgres',
  url: databaseUrl,
  entities: databaseEntities,
  migrations: [InitialSchema1764585600000],
  synchronize: false,
  // gen_random_uuid() is built into PostgreSQL 13+; never create extensions
  // implicitly. Schema creation is owned by the committed migration.
  installExtensions: false,
  uuidExtension: 'pgcrypto',
});
