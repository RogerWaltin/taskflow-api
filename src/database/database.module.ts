import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import { databaseEntities } from './entities/index.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        url: configService.getOrThrow<string>('DATABASE_URL'),
        // Schema changes are applied through committed migrations, never by
        // starting the application. Letting TypeORM install extensions would
        // make application startup mutate the database.
        synchronize: false,
        installExtensions: false,
        // On PostgreSQL 13+ gen_random_uuid() is part of core, so this only
        // selects the function TypeORM understands; no extension is created.
        uuidExtension: 'pgcrypto',
        entities: databaseEntities,
        autoLoadEntities: true,
        retryAttempts: 3,
        retryDelay: 1000,
      }),
    }),
  ],
})
export class DatabaseModule {}
