import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { DatabaseModule } from './database/database.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { TasksModule } from './tasks/tasks.module.js';
import { UsersModule } from './users/users.module.js';

import { validateEnvironment } from './config/env.validation.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnvironment,
    }),
    // In-memory, per-process throttling (Checkpoint 6). The window is
    // configured in seconds in the environment but @nestjs/throttler v6
    // expects milliseconds. Distributed Redis storage arrives in Phase 6.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => [
        {
          ttl:
            configService.getOrThrow<number>('AUTH_RATE_LIMIT_WINDOW_SECONDS') *
            1000,
          limit: configService.getOrThrow<number>('AUTH_RATE_LIMIT_MAX'),
        },
      ],
    }),
    DatabaseModule,
    AuthModule,
    UsersModule,
    ProjectsModule,
    TasksModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      // Registered after AuthModule's JwtAuthGuard and RolesGuard, so the
      // required guard order is JwtAuthGuard -> RolesGuard -> ThrottlerGuard.
      // Only register/login/refresh are throttled; every other controller
      // opts out with @SkipThrottle().
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
