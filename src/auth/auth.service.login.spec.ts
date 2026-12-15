import { UnauthorizedException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UserRole } from '../users/user-role.enum.js';
import { AuthService } from './auth.service.js';
import { AccessTokenService } from './access-token.service.js';
import { PasswordHasher } from './password-hasher.service.js';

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
    const repository = {
      createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
    };

    verify = vi.fn().mockResolvedValue(true);
    verifyDummy = vi.fn().mockResolvedValue(undefined);
    issue = vi.fn().mockReturnValue({
      tokenType: 'Bearer',
      accessToken: 'signed-access-token',
      expiresIn: 900,
    });

    service = new AuthService(
      {
        getRepository: vi.fn().mockReturnValue(repository),
      } as unknown as DataSource,
      { verify, verifyDummy } as unknown as PasswordHasher,
      { issue } as unknown as AccessTokenService,
    );
  });

  it('normalizes email, verifies the stored hash, and issues an access token', async () => {
    await expect(service.login(input)).resolves.toEqual({
      tokenType: 'Bearer',
      accessToken: 'signed-access-token',
      expiresIn: 900,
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
    expect(verifyDummy).not.toHaveBeenCalled();
  });

  it('performs dummy password verification for an unknown email', async () => {
    getOne.mockResolvedValue(null);

    await expect(service.login(input)).rejects.toMatchObject({
      response: {
        statusCode: 401,
        message: 'Invalid credentials',
        error: 'Unauthorized',
      },
    });

    expect(verifyDummy).toHaveBeenCalledWith(input.password);
    expect(verify).not.toHaveBeenCalled();
    expect(issue).not.toHaveBeenCalled();
  });

  it('returns the same 401 response for an incorrect password', async () => {
    verify.mockResolvedValue(false);

    await expect(service.login(input)).rejects.toMatchObject({
      response: {
        statusCode: 401,
        message: 'Invalid credentials',
        error: 'Unauthorized',
      },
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
      UnauthorizedException,
    );

    expect(verifyDummy).toHaveBeenCalledWith(input.password);
    expect(verify).not.toHaveBeenCalled();
    expect(issue).not.toHaveBeenCalled();
  });
});
