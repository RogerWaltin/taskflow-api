import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response, Request } from 'express';

import {
  AccessTokenService,
  type AccessTokenPayload,
} from './access-token.service.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';

interface AuthenticatedRequest extends Request {
  user?: AccessTokenPayload;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly accessTokenService: AccessTokenService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const response = context.switchToHttp().getResponse<Response>();
    const authorization = request.headers.authorization;
    const match =
      typeof authorization === 'string'
        ? /^Bearer\s+([^\s]+)$/i.exec(authorization)
        : null;

    if (!match) {
      response.setHeader('WWW-Authenticate', 'Bearer');
      throw new UnauthorizedException('Bearer access token required');
    }

    try {
      request.user = this.accessTokenService.verify(match[1]);
      return true;
    } catch {
      response.setHeader('WWW-Authenticate', 'Bearer');
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }
}
