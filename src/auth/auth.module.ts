import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AccessTokenService } from './access-token.service.js';
import { PasswordHasher } from './password-hasher.service.js';
import { RefreshTokenService } from './refresh-token.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { RolesGuard } from './roles.guard.js';
import { RequestContextModule } from '../common/observability/request-context.module.js';

@Module({
  imports: [RequestContextModule],
  exports: [PasswordHasher],
  controllers: [AuthController],
  providers: [
    AuthService,
    AccessTokenService,
    PasswordHasher,
    RefreshTokenService,
    {
      // Order matters: authenticate first (JwtAuthGuard attaches the
      // verified identity), then authorize by role (RolesGuard reads it).
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AuthModule {}
