import {
  createParamDecorator,
  ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';

import type { AccessTokenPayload } from './access-token.service.js';

interface AuthenticatedRequest extends Request {
  user: AccessTokenPayload;
}

/**
 * Reads the identity attached by JwtAuthGuard from the current request.
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AccessTokenPayload => {
    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();

    return request.user;
  },
);
