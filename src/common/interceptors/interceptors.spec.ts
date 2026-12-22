import { CallHandler, ExecutionContext, HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { delay, firstValueFrom, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import {
  asPinoLogger,
  createFakePinoLogger,
} from '../../../test/support/fake-pino-logger.js';
import { LoggingInterceptor } from './logging.interceptor.js';
import { TimingInterceptor } from './timing.interceptor.js';

function makeContext(response: Response): ExecutionContext {
  class FakeController {}
  function handler() {
    return undefined;
  }
  return {
    getClass: () => FakeController,
    getHandler: () => handler,
    switchToHttp: () => ({ getResponse: () => response }),
  } as unknown as ExecutionContext;
}

describe('TimingInterceptor', () => {
  it('sets Server-Timing on success and warns when slow', async () => {
    const logger = createFakePinoLogger();
    const response = {
      headersSent: false,
      setHeader: vi.fn(),
    } as unknown as Response;
    const config = {
      getOrThrow: vi.fn().mockReturnValue(1),
    } as unknown as ConfigService;
    const interceptor = new TimingInterceptor(config, asPinoLogger(logger));
    const next: CallHandler = { handle: () => of('ok').pipe(delay(10)) };

    await firstValueFrom(interceptor.intercept(makeContext(response), next));

    expect(response.setHeader).toHaveBeenCalledWith(
      'Server-Timing',
      expect.stringMatching(/^total;dur=\d+$/),
    );
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        handler: expect.stringContaining('handler'),
        durationMs: expect.any(Number),
      }),
      'slow request',
    );
  });

  it('sets Server-Timing on the error path too', async () => {
    const logger = createFakePinoLogger();
    const response = {
      headersSent: false,
      setHeader: vi.fn(),
    } as unknown as Response;
    const config = {
      getOrThrow: vi.fn().mockReturnValue(60_000),
    } as unknown as ConfigService;
    const interceptor = new TimingInterceptor(config, asPinoLogger(logger));
    const next: CallHandler = {
      handle: () => throwError(() => new Error('handler failed')),
    };

    await expect(
      firstValueFrom(interceptor.intercept(makeContext(response), next)),
    ).rejects.toThrow('handler failed');
    expect(response.setHeader).toHaveBeenCalledWith(
      'Server-Timing',
      expect.stringMatching(/^total;dur=\d+$/),
    );
  });
});

describe('LoggingInterceptor', () => {
  it('debug-logs handler start and completion without logging errors', async () => {
    const logger = createFakePinoLogger();
    const interceptor = new LoggingInterceptor(asPinoLogger(logger));
    const response = {} as Response;
    const next: CallHandler = { handle: () => of('ok') };

    await firstValueFrom(interceptor.intercept(makeContext(response), next));

    expect(logger.debug).toHaveBeenCalledWith(
      expect.objectContaining({ handler: expect.stringContaining('handler') }),
      'handler started',
    );
    expect(logger.debug).toHaveBeenCalledWith(
      expect.objectContaining({ durationMs: expect.any(Number) }),
      'handler completed',
    );
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('propagates handler errors untouched', async () => {
    const logger = createFakePinoLogger();
    const interceptor = new LoggingInterceptor(asPinoLogger(logger));
    const response = {} as Response;
    const failure = new Error('nope');
    const next: CallHandler = { handle: () => throwError(() => failure) };

    await expect(
      firstValueFrom(interceptor.intercept(makeContext(response), next)),
    ).rejects.toBe(failure);
    expect(HttpStatus.OK).toBe(200);
  });
});
