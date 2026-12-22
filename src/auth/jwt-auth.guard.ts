import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response, Request } from 'express';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import {
  AccessTokenService,
  type AccessTokenPayload,
} from './access-token.service.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { UnauthenticatedException } from '../common/errors/app.exception.js';
import { RequestContextService } from '../common/observability/request-context.js';

interface AuthenticatedRequest extends Request {
  user?: AccessTokenPayload;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly accessTokenService: AccessTokenService,
    private readonly requestContext: RequestContextService,
    @InjectPinoLogger(JwtAuthGuard.name)
    private readonly logger: PinoLogger,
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
      throw new UnauthenticatedException('Bearer access token required');
    }

    try {
      const identity = this.accessTokenService.verify(match[1]);
      request.user = identity;
      // Populate the request context from the verified identity only —
      // never from client-supplied headers or bodies — and bind the
      // same fields to the pino request logger so subsequent service
      // logs and the completion log carry userId/orgId.
      this.requestContext.setUser(identity.sub, identity.org);
      this.logger.assign({ userId: identity.sub, orgId: identity.org });
      return true;
    } catch {
      response.setHeader('WWW-Authenticate', 'Bearer');
      throw new UnauthenticatedException('Invalid or expired access token');
    }
  }
}
