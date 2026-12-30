import {
  INestApplication,
  ValidationPipe,
  VersioningType,
  RequestMethod,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ValidationError } from 'class-validator';
import { json } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { Logger as NestPinoLogger } from 'nestjs-pino';

import {
  ValidationFailedException,
  type ErrorDetail,
} from './common/errors/app.exception.js';
import {
  buildErrorEnvelope,
  mapUnknownException,
} from './common/errors/global-exception.filter.js';
import { createTimingFallbackMiddleware } from './common/interceptors/timing.interceptor.js';
import { requestIdMiddleware } from './common/observability/request-id.middleware.js';

/**
 * Flattens a class-validator error tree into envelope details. Nested
 * errors use dotted paths (e.g. `tasks.1.title`) so bulk payloads point
 * at the exact offending item.
 */
function flattenValidationErrors(
  errors: ValidationError[],
  parent = '',
): ErrorDetail[] {
  const details: ErrorDetail[] = [];

  for (const error of errors) {
    const property = parent ? `${parent}.${error.property}` : error.property;
    const messages = Object.values(error.constraints ?? {});
    if (messages.length > 0) {
      details.push({ field: property, errors: messages });
    }
    details.push(...flattenValidationErrors(error.children ?? [], property));
  }

  return details;
}

const PROTOTYPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isBodyParserError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const record = error as Record<string, unknown>;
  return (
    record.type === 'entity.parse.failed' ||
    record.type === 'entity.too.large' ||
    record.type === 'charset.unsupported' ||
    (record.status === 400 &&
      typeof record.message === 'string' &&
      record.message.includes('Prototype-sensitive'))
  );
}

/**
 * Body-parser failures happen in Express middleware, before Nest
 * routing, so the global exception filter never sees them. This
 * error-handling middleware renders them with the same mapper the
 * filter uses, keeping one envelope for every error. Anything that is
 * not a parser error is passed along untouched.
 */
function bodyParserErrorMiddleware(
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!isBodyParserError(error) || res.headersSent) {
    next(error);
    return;
  }
  const mapped = mapUnknownException(error);
  res.status(mapped.status).json(buildErrorEnvelope(mapped, req));
}

export function configureApp(app: INestApplication): void {
  // Replace Nest's built-in logger with the pino-backed one. Logs
  // emitted before this call are buffered when the app was created
  // with bufferLogs: true and flushed through pino here.
  const nestLogger = app.get(NestPinoLogger);
  app.useLogger(nestLogger);

  // Request id + AsyncLocalStorage context must be established before
  // anything that can throw, including the body parser.
  app.use(requestIdMiddleware);

  // Timing fallback for guard rejections: Nest runs guards before
  // interceptors, so TimingInterceptor never sees 401/403/429-throttler
  // responses. This middleware (registered before routing) injects
  // Server-Timing for those, and defers to the interceptor otherwise.
  const configService = app.get(ConfigService);
  app.use(
    createTimingFallbackMiddleware({
      slowRequestThresholdMs: configService.getOrThrow<number>(
        'SLOW_REQUEST_THRESHOLD_MS',
      ),
      // Only used if the per-request pino-http logger is somehow
      // absent at finish time; carries the same fields as params.
      logger: {
        warn: (obj: unknown, msg?: string) => {
          nestLogger.warn(msg ?? 'slow request', obj);
        },
      },
    }),
  );

  // Global API prefix
  app.setGlobalPrefix('api', {
    exclude: [
      { path: 'health', method: RequestMethod.ALL },
      { path: 'health/(.*)', method: RequestMethod.ALL },
    ],
  });

  // URI versioning
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  // Reject prototype-sensitive JSON keys while parsing, before class-
  // transformer can discard them and before any controller is reached.
  app.use(
    json({
      limit: '256kb',
      reviver(key, value) {
        if (PROTOTYPE_KEYS.has(key)) {
          throw Object.assign(
            new Error('Prototype-sensitive properties are not allowed'),
            { status: 400 },
          );
        }
        return value;
      },
    }),
  );
  app.use(bodyParserErrorMiddleware);

  // Global validation. Every validation failure is 400
  // VALIDATION_FAILED with structured per-field details (the Phase 2
  // nested-error 422 distinction was retired by Error Envelope v2).
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: false,
      },
      exceptionFactory: (errors) =>
        new ValidationFailedException(flattenValidationErrors(errors)),
    }),
  );
}
