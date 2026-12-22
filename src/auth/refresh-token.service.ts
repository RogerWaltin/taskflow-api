import { Injectable } from '@nestjs/common';

import { UnauthenticatedException } from '../common/errors/app.exception.js';
import { ConfigService } from '@nestjs/config';
import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';

export interface RefreshTokenPayload {
  sub: string;
  jti: string;
  fam: string;
  exp: number;
  iss: string;
  aud: string;
}

export interface IssuedRefreshToken {
  token: string;
  id: string;
  familyId: string;
  expiresAt: Date;
}

interface JwtHeader {
  alg?: unknown;
  typ?: unknown;
}

@Injectable()
export class RefreshTokenService {
  constructor(private readonly config: ConfigService) {}

  issue(userId: string, familyId: string = randomUUID()): IssuedRefreshToken {
    const id = randomUUID();
    const expiresIn = this.config.getOrThrow<number>('JWT_REFRESH_TTL_SECONDS');
    const now = Math.floor(Date.now() / 1000);
    const payload: RefreshTokenPayload = {
      sub: userId,
      jti: id,
      fam: familyId,
      exp: now + expiresIn,
      iss: this.config.getOrThrow<string>('JWT_ISSUER'),
      aud: this.config.getOrThrow<string>('JWT_AUDIENCE'),
    };

    const header = this.encode({ alg: 'HS256', typ: 'JWT' });
    const body = this.encode(payload);
    const unsigned = `${header}.${body}`;
    const signature = createHmac(
      'sha256',
      this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
    )
      .update(unsigned)
      .digest('base64url');

    return {
      token: `${unsigned}.${signature}`,
      id,
      familyId,
      expiresAt: new Date(payload.exp * 1000),
    };
  }

  verify(token: string): RefreshTokenPayload {
    try {
      if (token.length > 8192) {
        throw new Error('Invalid token length');
      }

      const parts = token.split('.');
      if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
        throw new Error('Malformed token');
      }

      const [headerPart, payloadPart, signaturePart] = parts;
      const header = this.decode<JwtHeader>(headerPart);
      if (header.alg !== 'HS256' || header.typ !== 'JWT') {
        throw new Error('Invalid algorithm');
      }

      const expected = createHmac(
        'sha256',
        this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      )
        .update(`${headerPart}.${payloadPart}`)
        .digest();
      const actual = Buffer.from(signaturePart, 'base64url');

      if (
        actual.length !== expected.length ||
        !timingSafeEqual(actual, expected)
      ) {
        throw new Error('Invalid signature');
      }

      const payload = this.decode<Partial<RefreshTokenPayload>>(payloadPart);
      const now = Math.floor(Date.now() / 1000);
      if (
        typeof payload.sub !== 'string' ||
        payload.sub.length === 0 ||
        typeof payload.jti !== 'string' ||
        payload.jti.length === 0 ||
        typeof payload.fam !== 'string' ||
        payload.fam.length === 0 ||
        typeof payload.exp !== 'number' ||
        !Number.isInteger(payload.exp) ||
        payload.exp <= now ||
        payload.iss !== this.config.getOrThrow<string>('JWT_ISSUER') ||
        payload.aud !== this.config.getOrThrow<string>('JWT_AUDIENCE')
      ) {
        throw new Error('Invalid claims');
      }

      return payload as RefreshTokenPayload;
    } catch {
      throw new UnauthenticatedException('Invalid or expired refresh token');
    }
  }

  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  matches(presented: string, storedHash: string): boolean {
    const actual = Buffer.from(this.hash(presented), 'hex');
    const expected = Buffer.from(storedHash, 'hex');

    return (
      actual.length === expected.length && timingSafeEqual(actual, expected)
    );
  }

  private encode(value: object): string {
    return Buffer.from(JSON.stringify(value)).toString('base64url');
  }

  private decode<T>(value: string): T {
    return JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as T;
  }
}
