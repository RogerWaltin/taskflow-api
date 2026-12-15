import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomUUID } from 'node:crypto';

import { UserEntity } from '../database/entities/user.entity.js';

export interface AccessTokenPayload {
  sub: string;
  org: string;
  role: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
  jti: string;
}

export interface AccessTokenResult {
  tokenType: 'Bearer';
  accessToken: string;
  expiresIn: number;
}

@Injectable()
export class AccessTokenService {
  constructor(private readonly configService: ConfigService) {}

  issue(
    user: Pick<UserEntity, 'id' | 'organizationId' | 'role'>,
  ): AccessTokenResult {
    const secret = this.configService.getOrThrow<string>('JWT_ACCESS_SECRET');
    const expiresIn = this.configService.getOrThrow<number>(
      'JWT_ACCESS_TTL_SECONDS',
    );
    const issuer = this.configService.getOrThrow<string>('JWT_ISSUER');
    const audience = this.configService.getOrThrow<string>('JWT_AUDIENCE');
    const issuedAt = Math.floor(Date.now() / 1000);

    const header = this.encode({ alg: 'HS256', typ: 'JWT' });
    const payload: AccessTokenPayload = {
      sub: user.id,
      org: user.organizationId,
      role: user.role,
      iss: issuer,
      aud: audience,
      iat: issuedAt,
      exp: issuedAt + expiresIn,
      jti: randomUUID(),
    };
    const encodedPayload = this.encode(payload);
    const unsignedToken = `${header}.${encodedPayload}`;
    const signature = createHmac('sha256', secret)
      .update(unsignedToken)
      .digest('base64url');

    return {
      tokenType: 'Bearer',
      accessToken: `${unsignedToken}.${signature}`,
      expiresIn,
    };
  }

  private encode(value: object): string {
    return Buffer.from(JSON.stringify(value)).toString('base64url');
  }
}
