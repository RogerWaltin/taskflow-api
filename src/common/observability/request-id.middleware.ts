import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

import { requestContextStorage } from './request-context.js';

/** Inbound request ids are accepted only in this exact shape. */
export const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/;

/**
 * Resolves the correlation id for a request. This function is the single
 * source of truth shared by the ALS middleware below and by pino-http's
 * `genReqId`, so the header, the ALS store, and the `reqId` field on every
 * log line can never disagree.
 *
 * Anything that is not one plain string matching the pattern — a missing
 * header, a repeated header (array or joined value), whitespace, control
 * characters, or more than 64 characters — is discarded and replaced with
 * a fresh UUID v4. Trusting arbitrary inbound ids would allow log
 * injection and unbounded values into every log pipeline.
 */
export function resolveRequestId(req: {
  headers: Record<string, string | string[] | undefined>;
}): string {
  const header = req.headers['x-request-id'];
  if (typeof header === 'string' && REQUEST_ID_PATTERN.test(header)) {
    return header;
  }
  return randomUUID();
}

type RequestWithId = Request & { id: string };

/**
 * Establishes the request context before anything else runs: determines
 * the id, stores it in AsyncLocalStorage, reflects it on the request
 * object (so pino-http reuses it), and sets the response header eagerly.
 * Setting the header here — before guards, pipes, or handlers can throw —
 * guarantees it is present on 401, 404, 429, and 500 responses too.
 */
export function requestIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const requestId = resolveRequestId(req);
  (req as RequestWithId).id = requestId;
  res.setHeader('x-request-id', requestId);
  requestContextStorage.run({ requestId }, () => next());
}
