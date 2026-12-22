import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import { getRequestContext } from './request-context.js';
import {
  requestIdMiddleware,
  resolveRequestId,
} from './request-id.middleware.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function reqWithHeader(header: string | string[] | undefined): Request {
  return {
    headers: header === undefined ? {} : { 'x-request-id': header },
  } as Request;
}

describe('resolveRequestId', () => {
  it('accepts a valid inbound id unchanged', () => {
    expect(resolveRequestId(reqWithHeader('ok-id-12345'))).toBe('ok-id-12345');
  });

  it.each([
    ['too short', 'abc'],
    ['too long', 'a'.repeat(65)],
    ['whitespace', 'has space id'],
    ['control characters', 'bad\nid-12345'],
    ['comma-joined repeat', 'id-one-123, id-two-456'],
  ])('replaces a %s inbound id with a generated UUID', (_label, header) => {
    expect(resolveRequestId(reqWithHeader(header))).toMatch(UUID_PATTERN);
  });

  it('replaces a repeated (array) header and a missing header', () => {
    expect(
      resolveRequestId(reqWithHeader(['id-one-123', 'id-two-456'])),
    ).toMatch(UUID_PATTERN);
    expect(resolveRequestId(reqWithHeader(undefined))).toMatch(UUID_PATTERN);
  });
});

describe('requestIdMiddleware', () => {
  it('stores the id in AsyncLocalStorage and sets the response header', () => {
    const req = reqWithHeader('trace-me-123');
    const res = { setHeader: vi.fn() } as unknown as Response;
    let idInsideContext: string | undefined;

    requestIdMiddleware(req, res, () => {
      idInsideContext = getRequestContext()?.requestId;
    });

    expect(idInsideContext).toBe('trace-me-123');
    expect(res.setHeader).toHaveBeenCalledWith('x-request-id', 'trace-me-123');
    expect(getRequestContext()).toBeUndefined();
  });
});
