import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { finalize, Observable } from 'rxjs';

import { getRequestContext } from '../observability/request-context.js';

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
