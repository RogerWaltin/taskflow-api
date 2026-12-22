import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { finalize, Observable } from 'rxjs';

import { getRequestContext } from '../observability/request-context.js';

/**
 * Set by TimingInterceptor when it has already handled timing for a
 * request, so the fallback middleware below never duplicates the
 * header or the slow-request log.
 */
export const TIMING_INTERCEPTOR_RAN = 'timingInterceptorRan';

type RequestWithLog = Request & {
  log?: { warn: (obj: unknown, msg?: string) => void };
};

/**
 * Fallback timing for requests rejected *before* interceptors run.
 *
 * Nest executes guards before interceptors, so TimingInterceptor never
 * sees 401/403/429-throttler rejections. This Express middleware runs
 * before routing instead: it records a monotonic start time and wraps
 * `res.writeHead` so a `Server-Timing` header is injected at header
 * flush time only when the interceptor has not already set one. On
 * `finish` it emits the slow-request warning for such requests (the
 * interceptor does so itself when it ran, marked via
 * `res.locals[TIMING_INTERCEPTOR_RAN]`). Guard order is untouched.
 */
export function createTimingFallbackMiddleware(options: {
  slowRequestThresholdMs: number;
  // Fallback only: the per-request pino-http logger on `req.log` is
  // preferred (it carries reqId); PinoLogger is request-scoped in
  // nestjs-pino, so it cannot be resolved once at setup time.
  logger?: { warn: (obj: unknown, msg?: string) => void };
}): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, next) => {
    const start = performance.now();
    const originalWriteHead = res.writeHead.bind(res);

    res.writeHead = ((...args: unknown[]): Response => {
      if (!res.headersSent && res.getHeader('Server-Timing') === undefined) {
        res.setHeader(
          'Server-Timing',
          `total;dur=${Math.round(performance.now() - start)}`,
        );
      }
      const writeHead = originalWriteHead as (...a: unknown[]) => Response;
      return writeHead(...args);
    }) as Response['writeHead'];

    res.on('finish', () => {
      if (res.locals[TIMING_INTERCEPTOR_RAN] === true) return;
      const durationMs = Math.round(performance.now() - start);
      if (durationMs >= options.slowRequestThresholdMs) {
        const handler = `${req.method} ${(req.originalUrl ?? req.url ?? '').split('?')[0]}`;
        const log = (req as RequestWithLog).log ?? options.logger;
        log?.warn(
          { reqId: getRequestContext()?.requestId, handler, durationMs },
          'slow request',
        );
      }
    });

    next();
  };
}

/**
 * Measures handler duration with a monotonic clock and publishes it as
 * a `Server-Timing` header. `finalize` runs on both the success and the
 * error path — when a handler throws, the error travels back through
 * this interceptor before the exception filter writes the response, so
 * the header is still settable on error responses. The payload is
 * never touched.
 */
@Injectable()
export class TimingInterceptor implements NestInterceptor {
  private readonly slowRequestThresholdMs: number;

  constructor(
    private readonly configService: ConfigService,
    @InjectPinoLogger(TimingInterceptor.name)
    private readonly logger: PinoLogger,
  ) {
    this.slowRequestThresholdMs = configService.getOrThrow<number>(
      'SLOW_REQUEST_THRESHOLD_MS',
    );
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const start = performance.now();
    const response = context.switchToHttp().getResponse<Response>();
    const handler = `${context.getClass().name}.${context.getHandler().name}`;

    return next.handle().pipe(
      finalize(() => {
        response.locals ??= {};
        response.locals[TIMING_INTERCEPTOR_RAN] = true;
        const durationMs = Math.round(performance.now() - start);
        if (!response.headersSent) {
          response.setHeader('Server-Timing', `total;dur=${durationMs}`);
        }
        if (durationMs >= this.slowRequestThresholdMs) {
          this.logger.warn(
            {
              reqId: getRequestContext()?.requestId,
              handler,
              durationMs,
            },
            'slow request',
          );
        }
      }),
    );
  }
}
