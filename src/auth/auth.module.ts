import { Module } from '@nestjs/common';

import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PasswordHasher } from './password-hasher.service.js';

@Module({
  controllers: [AuthController],
  providers: [AuthService, PasswordHasher],
})
export class AuthModule {}
