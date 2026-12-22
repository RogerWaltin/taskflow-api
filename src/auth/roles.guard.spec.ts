import { ExecutionContext } from '@nestjs/common';

import {
  ForbiddenAppException,
  UnauthenticatedException,
} from '../common/errors/app.exception.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UserRole } from '../users/user-role.enum.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { RolesGuard } from './roles.guard.js';
import { ROLES_KEY } from './roles.decorator.js';

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let isPublic: boolean;
  let handlerRoles: UserRole[] | undefined;
  let classRoles: UserRole[] | undefined;
  let request: { user?: { role: UserRole } };
  let context: ExecutionContext;

  beforeEach(() => {
    isPublic = false;
    handlerRoles = undefined;
    classRoles = undefined;
    request = { user: { role: UserRole.MEMBER } };

    // Simulates getAllAndOverride: handler metadata wins over class.
    const getAllAndOverride = vi.fn((key: string) => {
      if (key === IS_PUBLIC_KEY) return isPublic;
      if (key === ROLES_KEY) return handlerRoles ?? classRoles;
      return undefined;
    });

    context = {
      getHandler: vi.fn(),
      getClass: vi.fn(),
      switchToHttp: vi.fn().mockReturnValue({
        getRequest: vi.fn().mockReturnValue(request),
      }),
    } as unknown as ExecutionContext;

    guard = new RolesGuard({ getAllAndOverride } as never);
  });

  it('allows public routes without a user or role', () => {
    isPublic = true;
    handlerRoles = [UserRole.ADMIN];
    request.user = undefined;
    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows any authenticated user when no role metadata exists', () => {
    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows a user whose role is listed', () => {
    handlerRoles = [UserRole.ADMIN, UserRole.MEMBER];
    expect(guard.canActivate(context)).toBe(true);
  });

  it('rejects a user whose role is not listed with 403', () => {
    handlerRoles = [UserRole.ADMIN, UserRole.MANAGER];
    expect(() => guard.canActivate(context)).toThrow(ForbiddenAppException);
  });

  it('uses handler metadata over controller metadata', () => {
    handlerRoles = [UserRole.ADMIN];
    classRoles = [UserRole.MANAGER, UserRole.MEMBER];
    // MEMBER would pass the class metadata but not the handler override.
    expect(() => guard.canActivate(context)).toThrow(ForbiddenAppException);
  });

  it('falls back to controller metadata when the handler has none', () => {
    classRoles = [UserRole.MEMBER];
    expect(guard.canActivate(context)).toBe(true);
  });

  it('rejects a missing user on a role-restricted route as unauthenticated', () => {
    handlerRoles = [UserRole.ADMIN];
    request.user = undefined;
    expect(() => guard.canActivate(context)).toThrow(UnauthenticatedException);
  });

  it('rejects a missing user even without role metadata (defense in depth)', () => {
    request.user = undefined;
    expect(() => guard.canActivate(context)).toThrow(UnauthenticatedException);
  });
});
