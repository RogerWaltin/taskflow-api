import {
  Controller,
  Get,
  Inject,
  Res,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Response } from 'express';
import type { DataSource } from 'typeorm';

import { Public } from '../auth/public.decorator.js';
import {
  CACHE_REDIS_CLIENT,
  QUEUE_REDIS_CLIENT,
} from '../redis/redis.constants.js';
import type {
  CacheRedisClient,
  QueueRedisClient,
} from '../redis/redis.types.js';
import { ShutdownStateService } from './shutdown-state.service.js';

interface DependencyStatus {
  status: 'up' | 'down';
}

async function withTimeout<T>(
  operation: Promise<T>,
  timeoutMs: number,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error('Health check timed out')),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

@ApiTags('Health')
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
  @ApiOperation({ summary: 'Check process liveness' })
  @ApiResponse({ status: 200, description: 'The process is alive.' })
  live(@Res() response: Response): void {
    response.status(200).json({ status: 'ok' });
  }

  @Get('ready')
  @ApiOperation({ summary: 'Check dependency readiness' })
  @ApiResponse({ status: 200, description: 'Required dependencies are ready.' })
  @ApiResponse({
    status: 503,
    description: 'A required dependency is unavailable or shutdown has started.',
  })
  async ready(@Res() response: Response): Promise<void> {
    if (this.shutdownState.isShuttingDown()) {
      response.status(503).json({
        status: 'error',
        info: {},
        error: { shutdown: { status: 'down' } },
        details: { shutdown: { status: 'down' } },
      });
      return;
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
      status: healthy ? ('ok' as const) : ('error' as const),
      info: healthy ? details : {},
      error: healthy
        ? {}
        : Object.fromEntries(
            Object.entries(details).filter(
              ([, value]) => value.status === 'down',
            ),
          ),
      details,
    };

    response.status(healthy ? 200 : 503).json(result);
  }
}
