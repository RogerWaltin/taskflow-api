import 'reflect-metadata';
import { DataSource } from 'typeorm';

import { databaseEntities } from './entities/index.js';
import { InitialSchema1764585600000 } from './migrations/1764585600000-InitialSchema.js';
import { PhaseThreeIntegrityConstraints1765238400000 } from './migrations/1765238400000-PhaseThreeIntegrityConstraints.js';
import { TaskFeedIndexes1765238401000 } from './migrations/1765238401000-TaskFeedIndexes.js';
import { PhaseFourAuthFoundation1797244200000 } from './migrations/1797244200000-PhaseFourAuthFoundation.js';
import { RefreshTokenSessions1797330600000 } from './migrations/1797330600000-RefreshTokenSessions.js';
import { TaskCreatorAttribution1797417000000 } from './migrations/1797417000000-TaskCreatorAttribution.js';
import { NotificationLogs1797500000000 } from './migrations/1797500000000-NotificationLogs.js';

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error(
    'DATABASE_URL must be set before running database CLI commands.',
  );
}

export const AppDataSource = new DataSource({
  type: 'postgres',
  url: databaseUrl,
  entities: databaseEntities,
  migrations: [
    InitialSchema1764585600000,
    PhaseThreeIntegrityConstraints1765238400000,
    TaskFeedIndexes1765238401000,
    PhaseFourAuthFoundation1797244200000,
    RefreshTokenSessions1797330600000,
    TaskCreatorAttribution1797417000000,
    NotificationLogs1797500000000,
  ],
  synchronize: false,
  installExtensions: false,
  uuidExtension: 'pgcrypto',
});
