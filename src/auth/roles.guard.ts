import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { UserRole } from '../users/user-role.enum.js';
import type { AccessTokenPayload } from './access-token.service.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { ROLES_KEY } from './roles.decorator.js';
import {
  ForbiddenAppException,
  UnauthenticatedException,
} from '../common/errors/app.exception.js';

interface AuthenticatedRequest extends Request {
  user?: AccessTokenPayload;
}

/**
 * Route-level role authorization. Runs after JwtAuthGuard (registered
 * first via APP_GUARD), so on non-public routes request.user is the
 * verified token identity. Authentication failures remain the JWT
 * guard's job; this guard only answers "may this role proceed?".
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    // Defense in depth: JwtAuthGuard runs first and normally attaches
    // the user (or throws 401). If a non-public route reaches this guard
    // without an identity — e.g. guard order is ever changed — refuse
    // rather than silently allowing the request through.
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;

    if (!user) {
      throw new UnauthenticatedException('Bearer access token required');
    }

    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    if (!requiredRoles.includes(user.role)) {
      throw new ForbiddenAppException('Insufficient role for this operation');
    }

    return true;
  }
}
