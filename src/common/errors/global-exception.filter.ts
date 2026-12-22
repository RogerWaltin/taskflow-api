import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { Request, Response } from 'express';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { EntityNotFoundError, QueryFailedError } from 'typeorm';

import { getRequestContext } from '../observability/request-context.js';
import { resolveRequestId } from '../observability/request-id.middleware.js';
import {
  AppException,
  ErrorCodes,
  type ErrorCode,
  type ErrorDetail,
} from './app.exception.js';

export interface MappedError {
  status: number;
  code: ErrorCode;
  message: string;
  details?: ErrorDetail[];
  /** True when the client gets a generic 500 and the original goes to logs. */
  unexpected: boolean;
}

export interface ErrorEnvelope {
  error: {
    code: ErrorCode;
    message: string;
    status: number;
    requestId: string;
    timestamp: string;
    path: string;
    details?: ErrorDetail[];
  };
}

/**
 * Constraint name -> public field names for unique violations. This
 * allowlist is internal knowledge: the client sees only the public
 * field (`key`, `email`, `slug`), never the constraint name, the tenant
 * column, or PostgreSQL's `detail` text.
 */
const UNIQUE_CONSTRAINT_FIELDS: Record<
  string,
  { fields: string[]; message: string }
> = {
  projects_organization_id_key_uq: {
    fields: ['key'],
    message: 'A project with this key already exists in this organization',
  },
  users_email_uq: {
    fields: ['email'],
    message: 'An account with this email already exists',
  },
  users_organization_id_email_uq: {
    fields: ['email'],
    message: 'An account with this email already exists',
  },
  organizations_slug_uq: {
    fields: ['slug'],
    message: 'An organization with this slug already exists',
  },
};

const STATUS_FALLBACK: Record<number, { code: ErrorCode; message: string }> = {
  400: {
    code: ErrorCodes.VALIDATION_FAILED,
    message: 'Request validation failed',
  },
  401: { code: ErrorCodes.UNAUTHENTICATED, message: 'Unauthenticated' },
  403: { code: ErrorCodes.FORBIDDEN, message: 'Forbidden' },
  404: { code: ErrorCodes.NOT_FOUND, message: 'Resource not found' },
  409: { code: ErrorCodes.CONFLICT, message: 'Conflict' },
  413: {
    code: ErrorCodes.PAYLOAD_TOO_LARGE,
    message: 'Request body is too large',
  },
  415: {
    code: ErrorCodes.UNSUPPORTED_MEDIA_TYPE,
    message: 'Request body charset is not supported',
  },
  422: {
    code: ErrorCodes.VALIDATION_FAILED,
    message: 'Request validation failed',
  },
  429: { code: ErrorCodes.RATE_LIMITED, message: 'Too many requests' },
  500: {
    code: ErrorCodes.INTERNAL_ERROR,
    message: 'An unexpected error occurred',
  },
  503: { code: ErrorCodes.SERVICE_UNAVAILABLE, message: 'Service unavailable' },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

const PROTOTYPE_SENTINEL = 'Prototype-sensitive properties are not allowed';

/**
 * True when the error (or anything in its bounded `cause` chain) is our
 * JSON reviver's prototype-sensitive rejection. body-parser rethrows
 * that error with its message intact but stamps `type:
 * 'entity.parse.failed'` on it, so this must be checked *before* the
 * generic parse-failed branch or it can never match there. The message
 * itself is an internal sentinel and is never forwarded to clients.
 */
function isPrototypeSensitiveError(exception: unknown): boolean {
  let current: unknown = exception;
  for (let depth = 0; depth < 5 && isRecord(current); depth++) {
    if (
      typeof current.message === 'string' &&
      current.message.includes(PROTOTYPE_SENTINEL)
    ) {
      return true;
    }
    current = current.cause;
  }
  return false;
}

function httpExceptionMessage(exception: HttpException): string {
  const response: unknown = exception.getResponse();
  if (typeof response === 'string') {
    return response;
  }
  if (isRecord(response) && 'message' in response) {
    const message = response.message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message)) {
      return message
        .filter((m): m is string => typeof m === 'string')
        .join('; ');
    }
  }
  return '';
}

function mapQueryFailedError(error: QueryFailedError): MappedError | undefined {
  const driverError: unknown = error.driverError;
  if (!isRecord(driverError)) return undefined;

  // PostgreSQL SQLSTATE codes: 23505 unique, 23503 foreign key.
  if (driverError.code === '23505') {
    const constraint =
      typeof driverError.constraint === 'string' ? driverError.constraint : '';
    const known = UNIQUE_CONSTRAINT_FIELDS[constraint];
    return {
      status: HttpStatus.CONFLICT,
      code: ErrorCodes.CONFLICT,
      message:
        known?.message ??
        'A resource with the same unique value already exists',
      details: known?.fields.map((field) => ({
        field,
        errors: [`${field} already exists`],
      })),
      unexpected: false,
    };
  }
  if (driverError.code === '23503') {
    return {
      status: HttpStatus.CONFLICT,
      code: ErrorCodes.CONFLICT,
      message: 'A referenced resource could not be found',
      unexpected: false,
    };
  }
  return undefined;
}

/**
 * The single mapping used by both the Nest global filter and the
 * Express error-handling middleware for body-parser failures (which
 * occur in middleware, before Nest routing, so they never reach the
 * filter). Keeping one mapper guarantees one envelope everywhere.
 */
export function mapUnknownException(exception: unknown): MappedError {
  if (exception instanceof AppException) {
    return {
      status: exception.getStatus(),
      code: exception.code,
      message: exception.message,
      details: exception.details,
      unexpected: false,
    };
  }

  if (exception instanceof QueryFailedError) {
    const mapped = mapQueryFailedError(exception);
    if (mapped) return mapped;
  }

  if (exception instanceof EntityNotFoundError) {
    return {
      status: HttpStatus.NOT_FOUND,
      code: ErrorCodes.NOT_FOUND,
      message: 'Resource not found',
      unexpected: false,
    };
  }

  // Body-parser errors are plain objects (or Errors augmented with
  // `type`/`status` properties) rather than HttpExceptions.
  if (isRecord(exception)) {
    // Order matters: body-parser wraps our reviver's prototype-key
    // rejection as `entity.parse.failed`, so the specific check must
    // run before the generic parse-failed branch below.
    if (isPrototypeSensitiveError(exception)) {
      return {
        status: HttpStatus.BAD_REQUEST,
        code: ErrorCodes.VALIDATION_FAILED,
        message: 'Request validation failed',
        details: [
          {
            field: 'body',
            errors: ['Request body contains a prohibited property'],
          },
        ],
        unexpected: false,
      };
    }
    if (exception.type === 'entity.parse.failed') {
      return {
        status: HttpStatus.BAD_REQUEST,
        code: ErrorCodes.MALFORMED_JSON,
        message: 'Request body is not valid JSON',
        unexpected: false,
      };
    }
    if (exception.type === 'entity.too.large') {
      return {
        status: HttpStatus.PAYLOAD_TOO_LARGE,
        code: ErrorCodes.PAYLOAD_TOO_LARGE,
        message: 'Request body is too large',
        unexpected: false,
      };
    }
    if (exception.type === 'charset.unsupported') {
      // body-parser's message echoes the client-supplied charset; the
      // envelope uses a fixed message and never forwards it.
      return {
        status: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
        code: ErrorCodes.UNSUPPORTED_MEDIA_TYPE,
        message: 'Request body charset is not supported',
        unexpected: false,
      };
    }
  }

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const fallback = STATUS_FALLBACK[status];
    if (fallback) {
      const ownMessage = httpExceptionMessage(exception);
      return {
        status,
        code: fallback.code,
        // 5xx messages from libraries can embed internals; only trust
        // the client's own 4xx wording.
        message:
          status < 500 && ownMessage.length > 0 ? ownMessage : fallback.message,
        unexpected: status >= 500,
      };
    }
  }

  // Anything else — programming errors, infrastructure failures, and
  // non-Error throws like `throw 'x'` — gets the generic 500. The
  // original value is logged by the caller, never sent to the client.
  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    code: ErrorCodes.INTERNAL_ERROR,
    message: 'An unexpected error occurred',
    unexpected: true,
  };
}

export function requestPath(req: Request): string {
  return (req.originalUrl ?? req.url ?? '').split('?')[0] ?? '';
}

export function resolveEnvelopeRequestId(req: Request): string {
  const fromContext = getRequestContext()?.requestId;
  if (fromContext) return fromContext;
  const onRequest = (req as Request & { id?: unknown }).id;
  if (typeof onRequest === 'string' && onRequest.length > 0) return onRequest;
  return resolveRequestId(req);
}

export function buildErrorEnvelope(
  mapped: MappedError,
  req: Request,
): ErrorEnvelope {
  const error: ErrorEnvelope['error'] = {
    code: mapped.code,
    message: mapped.message,
    status: mapped.status,
    requestId: resolveEnvelopeRequestId(req),
    timestamp: new Date().toISOString(),
    path: requestPath(req),
  };
  if (mapped.details !== undefined && mapped.details.length > 0) {
    error.details = mapped.details;
  }
  return { error };
}

/**
 * Global exception filter (C5.8: registered via APP_FILTER so it gets
 * dependency injection). Renders Error Envelope v2 for every known and
 * unexpected failure, logs unexpected errors exactly once here at the
 * boundary (C5.2), and never throws itself.
 */
@Catch()
@Injectable()
export class GlobalExceptionFilter implements ExceptionFilter {
  constructor(
    private readonly httpAdapterHost: HttpAdapterHost,
    @InjectPinoLogger(GlobalExceptionFilter.name)
    private readonly logger: PinoLogger,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<Request>();

    try {
      if (response.headersSent) {
        this.logger.warn(
          {
            reqId: resolveEnvelopeRequestId(request),
            path: requestPath(request),
            method: this.httpAdapterHost.httpAdapter.getRequestMethod(request),
          },
          'exception after response was sent; not writing a second response',
        );
        return;
      }

      const mapped = mapUnknownException(exception);

      if (mapped.unexpected) {
        this.logger.error(
          {
            err: exception instanceof Error ? exception : String(exception),
            reqId: resolveEnvelopeRequestId(request),
            method: this.httpAdapterHost.httpAdapter.getRequestMethod(request),
            path: requestPath(request),
            code: mapped.code,
          },
          'unhandled exception',
        );
      }

      if (response.getHeader('x-request-id') === undefined) {
        response.setHeader('x-request-id', resolveEnvelopeRequestId(request));
      }
      // Headers already set by guards/throttler (WWW-Authenticate,
      // Retry-After) are deliberately left untouched.
      response.status(mapped.status).json(buildErrorEnvelope(mapped, request));
    } catch {
      // The filter must never throw: a failure here still yields a bare 500.
      try {
        if (!response.headersSent) {
          response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
            error: {
              code: ErrorCodes.INTERNAL_ERROR,
              message: 'An unexpected error occurred',
              status: HttpStatus.INTERNAL_SERVER_ERROR,
              requestId: resolveEnvelopeRequestId(request),
              timestamp: new Date().toISOString(),
              path: requestPath(request),
            },
          });
        }
      } catch {
        // Nothing safe left to do; the connection will be closed by Express.
      }
    }
  }
}
