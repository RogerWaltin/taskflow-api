import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Observable, tap } from 'rxjs';

import { getRequestContext } from '../observability/request-context.js';

/**
 * Debug-level handler lifecycle logs: one line when a handler starts,
 * one when it finishes, each with the handler name and (on completion)
 * its duration. Bodies are never logged. Errors are deliberately not
 * logged here — the global exception filter owns error logging (C5.2),
 * so the error simply propagates through untouched.
 */
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  constructor(
    @InjectPinoLogger(LoggingInterceptor.name)
    private readonly logger: PinoLogger,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const handler = `${context.getClass().name}.${context.getHandler().name}`;
    const reqId = getRequestContext()?.requestId;
    const start = performance.now();

    this.logger.debug({ reqId, handler }, 'handler started');

    return next.handle().pipe(
      tap({
        next: () => {
          this.logger.debug(
            {
              reqId,
              handler,
              durationMs: Math.round(performance.now() - start),
            },
            'handler completed',
          );
        },
      }),
    );
  }
}
