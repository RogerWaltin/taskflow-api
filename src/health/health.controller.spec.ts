import type { Response } from 'express';
import type { DataSource } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  CacheRedisClient,
  QueueRedisClient,
} from '../redis/redis.types.js';
import { HealthController } from './health.controller.js';
import { ShutdownStateService } from './shutdown-state.service.js';

function createResponse() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  } as unknown as Response;
}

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
    const response = createResponse();
    controller.live(response);
    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.json).toHaveBeenCalledWith({ status: 'ok' });
    expect(dataSource.query).not.toHaveBeenCalled();
    expect(cacheRedis.ping).not.toHaveBeenCalled();
    expect(queueRedis.ping).not.toHaveBeenCalled();
  });

  it('reports readiness when PostgreSQL and both Redis instances respond', async () => {
    const response = createResponse();
    await controller.ready(response);
    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'ok',
        details: {
          database: { status: 'up' },
          cacheRedis: { status: 'up' },
          queueRedis: { status: 'up' },
        },
      }),
    );
  });

  it('returns 503 when a required dependency is unavailable', async () => {
    cacheRedis.ping = vi
      .fn()
      .mockRejectedValue(new Error('connection refused'));
    const response = createResponse();
    await controller.ready(response);
    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'error',
        details: expect.objectContaining({
          cacheRedis: { status: 'down' },
        }),
      }),
    );
  });

  it('returns 503 once shutdown has begun', async () => {
    shutdownState.beforeApplicationShutdown();
    const response = createResponse();
    await controller.ready(response);
    expect(response.status).toHaveBeenCalledWith(503);
    expect(dataSource.query).not.toHaveBeenCalled();
  });
});
