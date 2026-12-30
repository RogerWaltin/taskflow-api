import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { LoggerModule } from 'nestjs-pino';

import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { CACHE_REDIS_CLIENT } from './redis/redis.constants.js';
import type { CacheRedisClient } from './redis/redis.types.js';
import { RedisThrottlerStorage } from './rate-limit/redis-throttler-storage.js';
import { AuthModule } from './auth/auth.module.js';
import { DatabaseModule } from './database/database.module.js';
import { DiagnosticsModule } from './diagnostics/diagnostics.module.js';
import { HealthModule } from './health/health.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { RedisModule } from './redis/redis.module.js';
import { TasksModule } from './tasks/tasks.module.js';
import { UsersModule } from './users/users.module.js';

import { GlobalExceptionFilter } from './common/errors/global-exception.filter.js';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor.js';
import { TimingInterceptor } from './common/interceptors/timing.interceptor.js';
import { RequestContextModule } from './common/observability/request-context.module.js';
import { createLoggerParams } from './common/observability/pino.config.js';
import {
  diagnosticsEnabled,
  validateEnvironment,
} from './config/env.validation.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnvironment,
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        createLoggerParams(configService),
    }),
    // Distributed throttling (Phase 6 Checkpoint 7): counters live in
    // cache Redis behind an atomic Lua increment, so every instance
    // shares one allowance per tracker. The window is configured in
    // seconds in the environment but @nestjs/throttler v6 expects
    // milliseconds.
    ThrottlerModule.forRootAsync({
      imports: [RedisModule],
      inject: [ConfigService, CACHE_REDIS_CLIENT],
      useFactory: (configService: ConfigService, redis: CacheRedisClient) => ({
        throttlers: [
          {
            ttl:
              configService.getOrThrow<number>(
                'AUTH_RATE_LIMIT_WINDOW_SECONDS',
              ) * 1000,
            limit: configService.getOrThrow<number>('AUTH_RATE_LIMIT_MAX'),
          },
        ],
        storage: new RedisThrottlerStorage(redis),
      }),
    }),
    // Domain events (Phase 6 Checkpoint 4): synchronous in-process
    // pub/sub. Services emit after successful commits; listeners
    // (cache invalidation today, notifications in a later checkpoint)
    // must never fail the originating operation.
    EventEmitterModule.forRoot({ global: true }),
    RequestContextModule,
    DatabaseModule,
    // Redis infrastructure only (Phase 6 Checkpoint 1): lazy clients,
    // no cache/queue behaviour yet. The in-memory throttler above is
    // deliberately unchanged in this checkpoint.
    RedisModule,
    // BullMQ job producers (Phase 6 Checkpoint 5): event listeners
    // that enqueue notification jobs onto Redis. No worker consumes
    // them yet — that is a later checkpoint.
    NotificationsModule,
    AuthModule,
    UsersModule,
    ProjectsModule,
    TasksModule,
    HealthModule,
    // Dev/test-only diagnostic routes (C5.10): the module is not even
    // imported in production, so the routes cannot exist there.
    ...(diagnosticsEnabled() ? [DiagnosticsModule] : []),
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TimingInterceptor,
    },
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
