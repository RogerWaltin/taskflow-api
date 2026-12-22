import type { IncomingMessage, ServerResponse } from 'node:http';

import type { ConfigService } from '@nestjs/config';
import type { Params } from 'nestjs-pino';

import { resolveRequestId } from './request-id.middleware.js';

/**
 * Paths whose values must never appear in a log line, whatever code path
 * produced the log. Redaction in the logger is a safety net: it protects
 * against a future developer (or a library) logging a whole request or
 * response object by accident. It complements — never replaces — the
 * rule "do not log sensitive values in the first place".
 */
const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'req.body.password',
  'req.body.refreshToken',
  'req.body.accessToken',
  'res.body.password',
  'res.body.refreshToken',
  'res.body.accessToken',
];

function genReqId(req: IncomingMessage, res: ServerResponse): string {
  // The ALS middleware runs first and stamps the resolved id on the
  // request; reuse it so pino's reqId, the ALS store, and the response
  // header always agree. `id` is set by our middleware, not by Express.
  const existing = (req as IncomingMessage & { id?: unknown }).id;
  const requestId =
    typeof existing === 'string' && existing.length > 0
      ? existing
      : resolveRequestId(req);
  if (!res.headersSent) {
    res.setHeader('x-request-id', requestId);
  }
  return requestId;
}

/**
 * Central nestjs-pino configuration. Registered with
 * LoggerModule.forRootAsync in AppModule so the level and pretty-print
 * choices come from validated configuration, never from ad-hoc
 * environment reads scattered through the codebase.
 */
export function createLoggerParams(configService: ConfigService): Params {
  const level = configService.getOrThrow<string>('LOG_LEVEL');
  const nodeEnv = configService.getOrThrow<string>('NODE_ENV');

  return {
    // Also update the per-request response logger on assign(), so the
    // completion log gains userId/orgId when the guard binds them after
    // authentication (see JwtAuthGuard).
    assignResponse: true,
    pinoHttp: {
      level,
      redact: REDACT_PATHS,
      genReqId,
      customLogLevel: (_req, res) => {
        if (res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
      serializers: {
        // Path only: query strings can carry sensitive values and are
        // not needed to identify a route in logs.
        req: (req: IncomingMessage) => ({
          method: req.method,
          url: (req.url ?? '').split('?')[0],
        }),
      },
      // Human-friendly output is a development convenience only.
      // Production must emit one JSON object per line on stdout.
      ...(nodeEnv === 'development'
        ? {
            transport: {
              target: 'pino-pretty',
              options: { colorize: true, singleLine: true },
            },
          }
        : {}),
    },
  };
}
