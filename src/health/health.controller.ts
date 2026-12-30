import {
  Controller,
  Get,
  HttpStatus,
  Inject,
  ServiceUnavailableException,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { SkipThrottle } from '@nestjs/throttler';
import type { DataSource } from 'typeorm';

import { Public } from '../auth/public.decorator.js';
import { CACHE_REDIS_CLIENT, QUEUE_REDIS_CLIENT } from '../redis/redis.constants.js';
import type { CacheRedisClient, QueueRedisClient } from '../redis/redis.types.js';
import { ShutdownStateService } from './shutdown-state.service.js';

interface DependencyStatus {
  status: 'up' | 'down';
}

async function withTimeout<T>(operation: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Health check timed out')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

@Public()
@SkipThrottle()
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(CACHE_REDIS_CLIENT) private readonly cacheRedis: CacheRedisClient,
    @Inject(QUEUE_REDIS_CLIENT) private readonly queueRedis: QueueRedisClient,
    private readonly shutdownState: ShutdownStateService,
  ) {}

  @Get('live')
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  async ready(): Promise<{
    status: 'ok' | 'error';
    info: Record<string, DependencyStatus>;
    error: Record<string, DependencyStatus>;
    details: Record<string, DependencyStatus>;
  }> {
    if (this.shutdownState.isShuttingDown()) {
      throw new ServiceUnavailableException('Application is shutting down');
    }

    const checks = await Promise.allSettled([
      withTimeout(this.dataSource.query('SELECT 1'), 1_000),
      withTimeout(this.cacheRedis.ping(), 1_000),
      withTimeout(this.queueRedis.ping(), 1_000),
    ]);
    const names = ['database', 'cacheRedis', 'queueRedis'] as const;
    const details = Object.fromEntries(
      names.map((name, index) => [
        name,
        { status: checks[index]?.status === 'fulfilled' ? 'up' : 'down' },
      ]),
    ) as Record<string, DependencyStatus>;
    const healthy = checks.every((check) => check.status === 'fulfilled');
    const result = {
      status: healthy ? 'ok' as const : 'error' as const,
      info: healthy ? details : {},
      error: healthy
        ? {}
        : Object.fromEntries(
            Object.entries(details).filter(([, value]) => value.status === 'down'),
          ),
      details,
    };

    if (!healthy) {
      throw new ServiceUnavailableException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        ...result,
      });
    }
    return result;
  }
}
