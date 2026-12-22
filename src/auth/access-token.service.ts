import { Injectable } from '@nestjs/common';

import { UnauthenticatedException } from '../common/errors/app.exception.js';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

import { UserRole } from '../users/user-role.enum.js';
import { UserEntity } from '../database/entities/user.entity.js';

export interface AccessTokenPayload {
  sub: string;
  org: string;
  role: UserRole;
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

interface JwtHeader {
  alg?: unknown;
  typ?: unknown;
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

  verify(token: string): AccessTokenPayload {
    try {
      if (token.length > 8192) {
        throw new Error('Token is too large');
      }

      const parts = token.split('.');
      if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
        throw new Error('Malformed token');
      }

      const [encodedHeader, encodedPayload, suppliedSignature] = parts;
      const header = this.decode<JwtHeader>(encodedHeader);
      if (header.alg !== 'HS256' || header.typ !== 'JWT') {
        throw new Error('Unsupported token algorithm or type');
      }

      const secret = this.configService.getOrThrow<string>('JWT_ACCESS_SECRET');
      const expectedSignature = createHmac('sha256', secret)
        .update(`${encodedHeader}.${encodedPayload}`)
        .digest();
      const actualSignature = Buffer.from(suppliedSignature, 'base64url');

      if (
        actualSignature.length !== expectedSignature.length ||
        !timingSafeEqual(actualSignature, expectedSignature)
      ) {
        throw new Error('Invalid token signature');
      }

      const payload = this.decode<Partial<AccessTokenPayload>>(encodedPayload);
      const issuer = this.configService.getOrThrow<string>('JWT_ISSUER');
      const audience = this.configService.getOrThrow<string>('JWT_AUDIENCE');
      const now = Math.floor(Date.now() / 1000);

      if (
        typeof payload.sub !== 'string' ||
        typeof payload.org !== 'string' ||
        !Object.values(UserRole).includes(payload.role as UserRole) ||
        typeof payload.jti !== 'string' ||
        typeof payload.iat !== 'number' ||
        !Number.isInteger(payload.iat) ||
        typeof payload.exp !== 'number' ||
        !Number.isInteger(payload.exp) ||
        payload.iss !== issuer ||
        payload.aud !== audience ||
        payload.iat > now ||
        payload.exp <= now ||
        payload.exp <= payload.iat
      ) {
        throw new Error('Invalid or expired token claims');
      }

      return payload as AccessTokenPayload;
    } catch {
      throw new UnauthenticatedException('Invalid or expired access token');
    }
  }

  private encode(value: object): string {
    return Buffer.from(JSON.stringify(value)).toString('base64url');
  }

  private decode<T>(value: string): T {
    return JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as T;
  }
}
