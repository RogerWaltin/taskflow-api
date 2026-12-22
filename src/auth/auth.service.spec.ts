import { RequestContextService } from '../common/observability/request-context.js';
import {
  asPinoLogger,
  createFakePinoLogger,
} from '../../test/support/fake-pino-logger.js';
import { DataSource, QueryFailedError } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OrganizationEntity } from '../database/entities/organization.entity.js';
import { RefreshTokenEntity } from '../database/entities/refresh-token.entity.js';
import { UserEntity } from '../database/entities/user.entity.js';
import { UserRole } from '../users/user-role.enum.js';
import { AuthService } from './auth.service.js';
import { PasswordHasher } from './password-hasher.service.js';
import { AccessTokenService } from './access-token.service.js';
import { RefreshTokenService } from './refresh-token.service.js';

describe('AuthService.register', () => {
  const input = {
    organizationName: 'Acme Corporation',
    name: 'Roger Waltin',
    email: '  ROGER@example.com ',
    password: 'a-long-secure-passphrase',
  };

  let service: AuthService;
  let transaction: ReturnType<typeof vi.fn>;
  let organizationRepository: {
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let userRepository: {
    findOneBy: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let refreshRepository: {
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let passwordHasher: { hash: ReturnType<typeof vi.fn> };
  let accessTokenService: { issue: ReturnType<typeof vi.fn> };
  let refreshTokenService: {
    issue: ReturnType<typeof vi.fn>;
    hash: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    organizationRepository = {
      create: vi.fn((value) => value),
      save: vi.fn(async (value) => ({
        ...value,
        id: '11111111-1111-4111-8111-111111111111',
      })),
    };
    userRepository = {
      findOneBy: vi.fn().mockResolvedValue(null),
      create: vi.fn((value) => value),
      save: vi.fn(async (value) => ({
        ...value,
        id: '22222222-2222-4222-8222-222222222222',
        createdAt: new Date('2026-12-14T10:00:00.000Z'),
      })),
    };
    refreshRepository = {
      create: vi.fn((value) => value),
      save: vi.fn(async (value) => value),
    };

    const manager = {
      getRepository: vi.fn((entity: unknown) => {
        if (entity === OrganizationEntity) return organizationRepository;
        if (entity === UserEntity) return userRepository;
        if (entity === RefreshTokenEntity) return refreshRepository;
        throw new Error('Unexpected repository');
      }),
    };

    transaction = vi.fn(async (work: (value: typeof manager) => unknown) =>
      work(manager),
    );

    passwordHasher = {
      hash: vi.fn().mockResolvedValue('$argon2id$encoded-hash'),
    };
    accessTokenService = {
      issue: vi.fn().mockReturnValue({
        tokenType: 'Bearer',
        accessToken: 'signed-access-token',
        expiresIn: 900,
      }),
    };
    refreshTokenService = {
      issue: vi.fn().mockReturnValue({
        id: '33333333-3333-4333-8333-333333333333',
        familyId: '44444444-4444-4444-8444-444444444444',
        token: 'signed-refresh-token',
        expiresAt: new Date('2026-12-21T10:00:00.000Z'),
      }),
      hash: vi.fn().mockReturnValue('a'.repeat(64)),
    };

    service = new AuthService(
      { transaction } as unknown as DataSource,
      passwordHasher as unknown as PasswordHasher,
      accessTokenService as unknown as AccessTokenService,
      refreshTokenService as unknown as RefreshTokenService,
      new RequestContextService(),
      asPinoLogger(createFakePinoLogger()),
    );
  });

  it('creates organization, first ADMIN, and refresh session in one transaction', async () => {
    const result = await service.register(input);

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(passwordHasher.hash).toHaveBeenCalledWith(input.password);
    expect(organizationRepository.save).toHaveBeenCalledTimes(1);
    expect(userRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: '11111111-1111-4111-8111-111111111111',
        email: 'roger@example.com',
        passwordHash: '$argon2id$encoded-hash',
        role: UserRole.ADMIN,
        isActive: true,
      }),
    );
    expect(refreshRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: '22222222-2222-4222-8222-222222222222',
        familyId: '44444444-4444-4444-8444-444444444444',
        tokenHash: 'a'.repeat(64),
      }),
    );
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(result.user.role).toBe(UserRole.ADMIN);
    expect(result).toMatchObject({
      tokenType: 'Bearer',
      accessToken: 'signed-access-token',
      expiresIn: 900,
      refreshToken: 'signed-refresh-token',
    });
    expect(accessTokenService.issue).toHaveBeenCalledTimes(1);
    expect(result.organization.slug).toMatch(/^acme-corporation-/);
  });

  it('propagates the email unique violation to the global filter (C5.5)', async () => {
    const driverError = Object.assign(new Error('duplicate key'), {
      code: '23505',
      constraint: 'users_email_uq',
    });
    const queryFailedError = new QueryFailedError(
      'INSERT INTO users (email) VALUES ($1)',
      ['roger@example.com'],
      driverError,
    );
    transaction.mockRejectedValue(queryFailedError);

    await expect(service.register(input)).rejects.toBe(queryFailedError);
  });

  it('rejects an existing email before creating an organization', async () => {
    userRepository.findOneBy.mockResolvedValue({ id: 'existing-user' });

    await expect(service.register(input)).rejects.toThrow(
      'An account with this email already exists',
    );

    expect(organizationRepository.save).not.toHaveBeenCalled();
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it('lets transaction failures propagate so the database rolls back all rows', async () => {
    userRepository.save.mockRejectedValue(new Error('insert failed'));

    await expect(service.register(input)).rejects.toThrow('insert failed');
    expect(organizationRepository.save).toHaveBeenCalledTimes(1);
    expect(userRepository.save).toHaveBeenCalledTimes(1);
    expect(refreshRepository.save).not.toHaveBeenCalled();
  });
});
