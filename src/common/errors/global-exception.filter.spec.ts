import { ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { Request, Response } from 'express';
import { QueryFailedError } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createFakePinoLogger,
  asPinoLogger,
} from '../../../test/support/fake-pino-logger.js';
import { requestContextStorage } from '../observability/request-context.js';
import { ConflictAppException, NotFoundAppException } from './app.exception.js';
import { GlobalExceptionFilter } from './global-exception.filter.js';

function makeHeaderHost(headersSent = false) {
  const response = {
    headersSent,
    getHeader: vi.fn().mockReturnValue('req-1234'),
    setHeader: vi.fn(),
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  const request = {
    method: 'POST',
    originalUrl: '/api/v1/projects?secret=1',
    url: '/api/v1/projects?secret=1',
    headers: {},
    id: 'req-1234',
  } as unknown as Request;
  const host = {
    switchToHttp: () => ({
      getResponse: () => response as unknown as Response,
      getRequest: () => request,
    }),
  } as unknown as ArgumentsHost;
  return { response, request, host };
}

describe('GlobalExceptionFilter (Error Envelope v2)', () => {
  let logger: ReturnType<typeof createFakePinoLogger>;
  let filter: GlobalExceptionFilter;

  beforeEach(() => {
    logger = createFakePinoLogger();
    filter = new GlobalExceptionFilter(
      {
        httpAdapter: { getRequestMethod: () => 'POST' },
      } as unknown as HttpAdapterHost,
      asPinoLogger(logger),
    );
  });

  function run(exception: unknown, headersSent = false) {
    const { response, host } = makeHeaderHost(headersSent);
    requestContextStorage.run({ requestId: 'req-1234' }, () => {
      filter.catch(exception, host);
    });
    return response;
  }

  it('maps an AppException to its own status, code, and message', () => {
    const response = run(new NotFoundAppException('Project not found'));
    expect(response.status).toHaveBeenCalledWith(404);
    expect(response.json).toHaveBeenCalledWith({
      error: {
        code: 'NOT_FOUND',
        message: 'Project not found',
        status: 404,
        requestId: 'req-1234',
        timestamp: expect.any(String),
        path: '/api/v1/projects',
      },
    });
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('maps a plain HttpException through the fallback table', () => {
    const response = run(new HttpException('Cannot GET', HttpStatus.NOT_FOUND));
    expect(response.json.mock.calls[0][0].error.code).toBe('NOT_FOUND');
  });

  it('maps body-parser plain-object errors explicitly', () => {
    const malformed = run({ type: 'entity.parse.failed', status: 400 });
    expect(malformed.json.mock.calls[0][0].error.code).toBe('MALFORMED_JSON');

    const tooLarge = run({ type: 'entity.too.large', status: 413 });
    expect(tooLarge.json.mock.calls[0][0].error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(tooLarge.status).toHaveBeenCalledWith(413);
  });

  it('maps charset.unsupported to a generic 415 without echoing the charset', () => {
    const response = run({
      type: 'charset.unsupported',
      status: 415,
      message: 'unsupported charset "SECRET-CHARSET-9000"',
    });
    const body = response.json.mock.calls[0][0] as {
      error: { code: string; message: string };
    };
    expect(response.status).toHaveBeenCalledWith(415);
    expect(body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    expect(JSON.stringify(body)).not.toContain('SECRET-CHARSET-9000');
  });

  it('checks the prototype sentinel before generic entity.parse.failed', () => {
    // body-parser stamps type=entity.parse.failed on our reviver error
    // while keeping its message; the specific mapping must win.
    const response = run({
      type: 'entity.parse.failed',
      status: 400,
      message: 'Prototype-sensitive properties are not allowed',
    });
    const body = response.json.mock.calls[0][0] as {
      error: {
        code: string;
        details?: { field: string; errors: string[] }[];
      };
    };
    expect(response.status).toHaveBeenCalledWith(400);
    expect(body.error.code).toBe('VALIDATION_FAILED');
    expect(body.error.details).toEqual([
      {
        field: 'body',
        errors: ['Request body contains a prohibited property'],
      },
    ]);
    expect(JSON.stringify(body)).not.toContain('Prototype-sensitive');
  });

  it('finds the prototype sentinel through a cause chain', () => {
    const inner = new Error('Prototype-sensitive properties are not allowed');
    const wrapped = Object.assign(new Error('parse failed'), {
      type: 'entity.parse.failed',
      status: 400,
      cause: inner,
    });
    const response = run(wrapped);
    expect(response.json.mock.calls[0][0].error.code).toBe('VALIDATION_FAILED');
  });

  it('maps a unique violation to 409 naming only the public field', () => {
    const driverError = Object.assign(new Error('duplicate key'), {
      code: '23505',
      constraint: 'projects_organization_id_key_uq',
      detail: '(organization_id, key)=(1111, TF) already exists',
    });
    const response = run(new QueryFailedError('INSERT', [], driverError));
    const body = response.json.mock.calls[0][0] as {
      error: { code: string; details?: { field: string }[] };
    };
    expect(response.status).toHaveBeenCalledWith(409);
    expect(body.error.code).toBe('CONFLICT');
    expect(body.error.details?.[0]?.field).toBe('key');
    expect(JSON.stringify(body)).not.toContain(
      'projects_organization_id_key_uq',
    );
    expect(JSON.stringify(body)).not.toContain('organization_id');
  });

  it('maps a foreign-key violation to 409 CONFLICT', () => {
    const driverError = Object.assign(new Error('fk'), { code: '23503' });
    const response = run(new QueryFailedError('INSERT', [], driverError));
    expect(response.status).toHaveBeenCalledWith(409);
    expect(response.json.mock.calls[0][0].error.code).toBe('CONFLICT');
  });

  it('sanitizes unexpected Errors and logs the original once', () => {
    const response = run(new Error('boom with secrets'));
    const body = response.json.mock.calls[0][0] as {
      error: { code: string; message: string };
    };
    expect(response.status).toHaveBeenCalledWith(500);
    expect(body.error.code).toBe('INTERNAL_ERROR');
    expect(body.error.message).toBe('An unexpected error occurred');
    expect(JSON.stringify(body)).not.toContain('boom');
    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  it('sanitizes non-Error throws', () => {
    const response = run('unexpected');
    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json.mock.calls[0][0].error.code).toBe('INTERNAL_ERROR');
    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  it('does nothing when headers were already sent', () => {
    const response = run(new ConflictAppException('nope'), true);
    expect(response.status).not.toHaveBeenCalled();
    expect(response.json).not.toHaveBeenCalled();
  });
});
