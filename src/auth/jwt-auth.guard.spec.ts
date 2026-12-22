import { ExecutionContext } from '@nestjs/common';

import { UnauthenticatedException } from '../common/errors/app.exception.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UserRole } from '../users/user-role.enum.js';
import { RequestContextService } from '../common/observability/request-context.js';
import {
  asPinoLogger,
  createFakePinoLogger,
} from '../../test/support/fake-pino-logger.js';
import { AccessTokenService } from './access-token.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let getAllAndOverride: ReturnType<typeof vi.fn>;
  let verify: ReturnType<typeof vi.fn>;
  let request: { headers: Record<string, string>; user?: unknown };
  let response: { setHeader: ReturnType<typeof vi.fn> };
  let context: ExecutionContext;

  beforeEach(() => {
    getAllAndOverride = vi.fn().mockReturnValue(false);
    verify = vi.fn().mockReturnValue({
      sub: 'user-id',
      org: 'organization-id',
      role: UserRole.ADMIN,
      iss: 'taskflow',
      aud: 'taskflow-api',
      iat: 100,
      exp: 200,
      jti: 'token-id',
    });
    request = { headers: {} };
    response = { setHeader: vi.fn() };
    context = {
      getHandler: vi.fn(),
      getClass: vi.fn(),
      switchToHttp: vi.fn().mockReturnValue({
        getRequest: vi.fn().mockReturnValue(request),
        getResponse: vi.fn().mockReturnValue(response),
      }),
    } as unknown as ExecutionContext;
    guard = new JwtAuthGuard(
      { getAllAndOverride } as never,
      { verify } as unknown as AccessTokenService,
      new RequestContextService(),
      asPinoLogger(createFakePinoLogger()),
    );
  });

  it('allows public routes without a token', () => {
    getAllAndOverride.mockReturnValue(true);
    expect(guard.canActivate(context)).toBe(true);
    expect(verify).not.toHaveBeenCalled();
  });

  it('rejects a missing bearer token with a bearer challenge', () => {
    expect(() => guard.canActivate(context)).toThrow(UnauthenticatedException);
    expect(response.setHeader).toHaveBeenCalledWith(
      'WWW-Authenticate',
      'Bearer',
    );
  });

  it('verifies the token and attaches identity to the request', () => {
    request.headers.authorization = 'Bearer valid-token';
    expect(guard.canActivate(context)).toBe(true);
    expect(verify).toHaveBeenCalledWith('valid-token');
    expect(request.user).toMatchObject({
      sub: 'user-id',
      org: 'organization-id',
    });
  });

  it('rejects invalid tokens with a bearer challenge', () => {
    request.headers.authorization = 'Bearer invalid-token';
    verify.mockImplementation(() => {
      throw new UnauthenticatedException('Invalid or expired access token');
    });
    expect(() => guard.canActivate(context)).toThrow(UnauthenticatedException);
    expect(response.setHeader).toHaveBeenCalledWith(
      'WWW-Authenticate',
      'Bearer',
    );
  });
});
