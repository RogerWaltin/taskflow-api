import { CallHandler, ExecutionContext, HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';
import { delay, firstValueFrom, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import {
  asPinoLogger,
  createFakePinoLogger,
} from '../../../test/support/fake-pino-logger.js';
import { LoggingInterceptor } from './logging.interceptor.js';
import {
  createTimingFallbackMiddleware,
  TIMING_INTERCEPTOR_RAN,
  TimingInterceptor,
} from './timing.interceptor.js';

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

describe('createTimingFallbackMiddleware', () => {
  function makeExchange() {
    const headers = new Map<string, string>();
    let finishCallback: (() => void) | undefined;
    const response = {
      headersSent: false,
      locals: {} as Record<string, unknown>,
      getHeader: (name: string) => headers.get(name.toLowerCase()) ?? undefined,
      setHeader: (name: string, value: string) => {
        headers.set(name.toLowerCase(), value);
      },
      writeHead: vi.fn(function (this: unknown) {
        return this;
      }),
      on: (event: string, callback: () => void) => {
        if (event === 'finish') finishCallback = callback;
      },
    };
    const request = {
      method: 'GET',
      url: '/api/v1/projects?x=1',
      originalUrl: '/api/v1/projects?x=1',
      headers: {},
    } as unknown as Request;
    return {
      request,
      response: response as unknown as Response,
      headers,
      finish: () => finishCallback?.(),
    };
  }

  it('injects Server-Timing at writeHead and logs slow once on finish', () => {
    const logger = createFakePinoLogger();
    const middleware = createTimingFallbackMiddleware({
      slowRequestThresholdMs: 0,
      logger: asPinoLogger(logger),
    });
    const { request, response, headers, finish } = makeExchange();
    const next = vi.fn() as unknown as NextFunction;

    middleware(request, response, next);
    expect(next).toHaveBeenCalledTimes(1);
    response.writeHead(200);

    expect(headers.get('server-timing')).toMatch(/^total;dur=\d+$/);
    finish();
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ durationMs: expect.any(Number) }),
      'slow request',
    );
  });

  it('preserves an interceptor-set header and does not re-log when it ran', () => {
    const logger = createFakePinoLogger();
    const middleware = createTimingFallbackMiddleware({
      slowRequestThresholdMs: 0,
      logger: asPinoLogger(logger),
    });
    const { request, response, headers, finish } = makeExchange();
    const next = vi.fn() as unknown as NextFunction;

    middleware(request, response, next);
    response.setHeader('Server-Timing', 'total;dur=42');
    response.locals[TIMING_INTERCEPTOR_RAN] = true;
    response.writeHead(200);
    finish();

    expect(headers.get('server-timing')).toBe('total;dur=42');
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
