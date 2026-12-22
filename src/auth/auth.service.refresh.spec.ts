import { UnauthenticatedException } from '../common/errors/app.exception.js';
import { RequestContextService } from '../common/observability/request-context.js';
import {
  asPinoLogger,
  createFakePinoLogger,
} from '../../test/support/fake-pino-logger.js';
import { DataSource } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RefreshTokenEntity } from '../database/entities/refresh-token.entity.js';
import { UserRole } from '../users/user-role.enum.js';
import { AccessTokenService } from './access-token.service.js';
import { AuthService } from './auth.service.js';
import { PasswordHasher } from './password-hasher.service.js';
import { RefreshTokenService } from './refresh-token.service.js';

describe('AuthService refresh-token lifecycle', () => {
  const user = {
    id: '22222222-2222-4222-8222-222222222222',
    organizationId: '11111111-1111-4111-8111-111111111111',
    role: UserRole.ADMIN,
    isActive: true,
  };
  const familyId = '44444444-4444-4444-8444-444444444444';
  const storedToken = {
    id: '33333333-3333-4333-8333-333333333333',
    userId: user.id,
    familyId,
    tokenHash: 'a'.repeat(64),
    expiresAt: new Date(Date.now() + 60_000),
    usedAt: null,
    revokedAt: null,
  };
  const claims = { sub: user.id, jti: storedToken.id, fam: familyId };

  let service: AuthService;
  let findToken: ReturnType<typeof vi.fn>;
  let updateToken: ReturnType<typeof vi.fn>;
  let saveToken: ReturnType<typeof vi.fn>;
  let findUser: ReturnType<typeof vi.fn>;
  let verifyRefresh: ReturnType<typeof vi.fn>;
  let issueRefresh: ReturnType<typeof vi.fn>;
  let issueAccess: ReturnType<typeof vi.fn>;
  let transaction: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    findToken = vi.fn().mockResolvedValue(storedToken);
    updateToken = vi.fn().mockResolvedValue({ affected: 1 });
    saveToken = vi.fn().mockResolvedValue(undefined);
    findUser = vi.fn().mockResolvedValue(user);
    verifyRefresh = vi.fn().mockReturnValue(claims);
    issueRefresh = vi.fn().mockReturnValue({
      id: '55555555-5555-4555-8555-555555555555',
      familyId,
      token: 'rotated-refresh-token',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
    issueAccess = vi.fn().mockReturnValue({
      tokenType: 'Bearer',
      accessToken: 'new-access-token',
      expiresIn: 900,
    });

    const tokenRepository = {
      findOneBy: findToken,
      update: updateToken,
      create: vi.fn((value) => value),
      save: saveToken,
    };
    const userRepository = { findOneBy: findUser };
    const manager = {
      getRepository: vi.fn((entity: unknown) =>
        entity === RefreshTokenEntity ? tokenRepository : userRepository,
      ),
    };
    transaction = vi.fn(async (work: (value: typeof manager) => unknown) =>
      work(manager),
    );

    service = new AuthService(
      {
        getRepository: vi.fn((entity: unknown) =>
          entity === RefreshTokenEntity ? tokenRepository : userRepository,
        ),
        transaction,
      } as unknown as DataSource,
      {} as PasswordHasher,
      { issue: issueAccess } as unknown as AccessTokenService,
      {
        verify: verifyRefresh,
        issue: issueRefresh,
        hash: vi.fn().mockReturnValue('b'.repeat(64)),
        matches: vi.fn().mockReturnValue(true),
      } as unknown as RefreshTokenService,
      new RequestContextService(),
      asPinoLogger(createFakePinoLogger()),
    );
  });

  it('marks the old token used and inserts its replacement in one transaction', async () => {
    await expect(
      service.refresh({ refreshToken: 'old-refresh-token' }),
    ).resolves.toEqual({
      tokenType: 'Bearer',
      accessToken: 'new-access-token',
      expiresIn: 900,
      refreshToken: 'rotated-refresh-token',
    });

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(updateToken).toHaveBeenCalledWith(
      {
        id: storedToken.id,
        usedAt: expect.anything(),
        revokedAt: expect.anything(),
      },
      { usedAt: expect.any(Date) },
    );
    expect(saveToken).toHaveBeenCalledWith(
      expect.objectContaining({
        id: '55555555-5555-4555-8555-555555555555',
        familyId,
        userId: user.id,
      }),
    );
    expect(issueRefresh).toHaveBeenCalledWith(user.id, familyId);
  });

  it('revokes the family when a previously used token is replayed', async () => {
    findToken.mockResolvedValue({ ...storedToken, usedAt: new Date() });

    await expect(
      service.refresh({ refreshToken: 'old-refresh-token' }),
    ).rejects.toBeInstanceOf(UnauthenticatedException);

    expect(updateToken).toHaveBeenCalledWith(
      { familyId, revokedAt: expect.anything() },
      { revokedAt: expect.any(Date) },
    );
    expect(transaction).not.toHaveBeenCalled();
  });

  it('revokes the family after losing a concurrent rotation race', async () => {
    updateToken
      .mockResolvedValueOnce({ affected: 0 })
      .mockResolvedValueOnce({ affected: 1 });

    await expect(
      service.refresh({ refreshToken: 'old-refresh-token' }),
    ).rejects.toBeInstanceOf(UnauthenticatedException);

    expect(updateToken).toHaveBeenNthCalledWith(
      1,
      {
        id: storedToken.id,
        usedAt: expect.anything(),
        revokedAt: expect.anything(),
      },
      { usedAt: expect.any(Date) },
    );
    expect(updateToken).toHaveBeenNthCalledWith(
      2,
      { familyId, revokedAt: expect.anything() },
      { revokedAt: expect.any(Date) },
    );
    expect(saveToken).not.toHaveBeenCalled();
  });

  it('returns from logout for malformed tokens without querying the database', async () => {
    verifyRefresh.mockImplementation(() => {
      throw new UnauthenticatedException('Invalid or expired refresh token');
    });

    await expect(
      service.logout({ refreshToken: 'malformed' }),
    ).resolves.toBeUndefined();
    expect(findToken).not.toHaveBeenCalled();
  });

  it('revokes a token family on logout', async () => {
    await expect(
      service.logout({ refreshToken: 'old-refresh-token' }),
    ).resolves.toBeUndefined();
    expect(updateToken).toHaveBeenCalledWith(
      { familyId, revokedAt: expect.anything() },
      { revokedAt: expect.any(Date) },
    );
  });
});
