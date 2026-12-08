import 'reflect-metadata';
import { DataSource } from 'typeorm';

import { databaseEntities } from './entities/index.js';
import { InitialSchema1764585600000 } from './migrations/1764585600000-InitialSchema.js';
import { PhaseThreeIntegrityConstraints1765238400000 } from './migrations/1765238400000-PhaseThreeIntegrityConstraints.js';
import { TaskFeedIndexes1765238401000 } from './migrations/1765238401000-TaskFeedIndexes.js';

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
  migrations: [
    InitialSchema1764585600000,
    PhaseThreeIntegrityConstraints1765238400000,
    TaskFeedIndexes1765238401000,
  ],
  synchronize: false,
  installExtensions: false,
  uuidExtension: 'pgcrypto',
});
