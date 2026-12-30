import { ServiceUnavailableException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CacheRedisClient, QueueRedisClient } from '../redis/redis.types.js';
import { HealthController } from './health.controller.js';
import { ShutdownStateService } from './shutdown-state.service.js';

describe('HealthController', () => {
  const dataSource = {
    query: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
  } as unknown as DataSource;
  const cacheRedis = {
    ping: vi.fn().mockResolvedValue('PONG'),
  } as unknown as CacheRedisClient;
  const queueRedis = {
    ping: vi.fn().mockResolvedValue('PONG'),
  } as unknown as QueueRedisClient;
  let shutdownState: ShutdownStateService;
  let controller: HealthController;

  beforeEach(() => {
    vi.clearAllMocks();
    shutdownState = new ShutdownStateService();
    controller = new HealthController(
      dataSource,
      cacheRedis,
      queueRedis,
      shutdownState,
    );
  });

  it('reports liveness without touching dependencies', () => {
    expect(controller.live()).toEqual({ status: 'ok' });
    expect(dataSource.query).not.toHaveBeenCalled();
    expect(cacheRedis.ping).not.toHaveBeenCalled();
    expect(queueRedis.ping).not.toHaveBeenCalled();
  });

  it('reports readiness when PostgreSQL and both Redis instances respond', async () => {
    await expect(controller.ready()).resolves.toMatchObject({
      status: 'ok',
      details: {
        database: { status: 'up' },
        cacheRedis: { status: 'up' },
        queueRedis: { status: 'up' },
      },
    });
  });

  it('returns 503 when a required dependency is unavailable', async () => {
    cacheRedis.ping = vi.fn().mockRejectedValue(new Error('connection refused'));
    await expect(controller.ready()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('returns 503 once shutdown has begun', async () => {
    shutdownState.beforeApplicationShutdown();
    await expect(controller.ready()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(dataSource.query).not.toHaveBeenCalled();
  });
});
