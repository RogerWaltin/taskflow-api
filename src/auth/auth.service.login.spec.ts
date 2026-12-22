import { UnauthenticatedException } from '../common/errors/app.exception.js';
import { RequestContextService } from '../common/observability/request-context.js';
import {
  asPinoLogger,
  createFakePinoLogger,
} from '../../test/support/fake-pino-logger.js';
import { DataSource } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UserRole } from '../users/user-role.enum.js';
import { UserEntity } from '../database/entities/user.entity.js';
import { RefreshTokenEntity } from '../database/entities/refresh-token.entity.js';
import { AuthService } from './auth.service.js';
import { AccessTokenService } from './access-token.service.js';
import { PasswordHasher } from './password-hasher.service.js';
import { RefreshTokenService } from './refresh-token.service.js';

describe('AuthService.login', () => {
  const input = {
    email: '  ROGER@example.com ',
    password: 'correct-long-passphrase',
  };

  let service: AuthService;
  let getOne: ReturnType<typeof vi.fn>;
  let addSelect: ReturnType<typeof vi.fn>;
  let where: ReturnType<typeof vi.fn>;
  let verify: ReturnType<typeof vi.fn>;
  let verifyDummy: ReturnType<typeof vi.fn>;
  let issue: ReturnType<typeof vi.fn>;
  let saveRefresh: ReturnType<typeof vi.fn>;

  const activeUser = {
    id: '22222222-2222-4222-8222-222222222222',
    organizationId: '11111111-1111-4111-8111-111111111111',
    email: 'roger@example.com',
    name: 'Roger',
    role: UserRole.ADMIN,
    isActive: true,
    passwordHash: '$argon2id$encoded-hash',
  };

  beforeEach(() => {
    getOne = vi.fn().mockResolvedValue(activeUser);
    where = vi.fn().mockReturnThis();
    addSelect = vi.fn().mockReturnThis();
    const queryBuilder = { addSelect, where, getOne };
    saveRefresh = vi.fn().mockResolvedValue(undefined);
    const userRepository = {
      createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
    };
    const refreshRepository = { save: saveRefresh };

    verify = vi.fn().mockResolvedValue(true);
    verifyDummy = vi.fn().mockResolvedValue(undefined);
    issue = vi.fn().mockReturnValue({
      tokenType: 'Bearer',
      accessToken: 'signed-access-token',
      expiresIn: 900,
    });

    service = new AuthService(
      {
        getRepository: vi.fn((entity: unknown) =>
          entity === UserEntity
            ? userRepository
            : entity === RefreshTokenEntity
              ? refreshRepository
              : (() => {
                  throw new Error('Unexpected repository');
                })(),
        ),
      } as unknown as DataSource,
      { verify, verifyDummy } as unknown as PasswordHasher,
      { issue } as unknown as AccessTokenService,
      {
        issue: vi.fn().mockReturnValue({
          id: '33333333-3333-4333-8333-333333333333',
          familyId: '44444444-4444-4444-8444-444444444444',
          token: 'signed-refresh-token',
          expiresAt: new Date('2026-12-21T10:00:00.000Z'),
        }),
        hash: vi.fn().mockReturnValue('a'.repeat(64)),
      } as unknown as RefreshTokenService,
      new RequestContextService(),
      asPinoLogger(createFakePinoLogger()),
    );
  });

  it('normalizes email, verifies the stored hash, and issues a token pair', async () => {
    await expect(service.login(input)).resolves.toMatchObject({
      tokenType: 'Bearer',
      accessToken: 'signed-access-token',
      expiresIn: 900,
      refreshToken: 'signed-refresh-token',
    });

    expect(where).toHaveBeenCalledWith('user.email = :email', {
      email: 'roger@example.com',
    });
    expect(addSelect).toHaveBeenCalledWith('user.passwordHash');
    expect(verify).toHaveBeenCalledWith(
      activeUser.passwordHash,
      input.password,
    );
    expect(issue).toHaveBeenCalledWith(activeUser);
    expect(saveRefresh).toHaveBeenCalledTimes(1);
    expect(verifyDummy).not.toHaveBeenCalled();
  });

  it('performs dummy password verification for an unknown email', async () => {
    getOne.mockResolvedValue(null);

    await expect(service.login(input)).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Invalid credentials',
    });

    expect(verifyDummy).toHaveBeenCalledWith(input.password);
    expect(verify).not.toHaveBeenCalled();
    expect(issue).not.toHaveBeenCalled();
  });

  it('returns the same 401 response for an incorrect password', async () => {
    verify.mockResolvedValue(false);

    await expect(service.login(input)).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Invalid credentials',
    });
    expect(verify).toHaveBeenCalledTimes(1);
    expect(issue).not.toHaveBeenCalled();
  });

  it('uses dummy verification for inactive legacy accounts', async () => {
    getOne.mockResolvedValue({
      ...activeUser,
      isActive: false,
      passwordHash: '!legacy-account-disabled!',
    });

    await expect(service.login(input)).rejects.toBeInstanceOf(
      UnauthenticatedException,
    );

    expect(verifyDummy).toHaveBeenCalledWith(input.password);
    expect(verify).not.toHaveBeenCalled();
    expect(issue).not.toHaveBeenCalled();
  });
});
