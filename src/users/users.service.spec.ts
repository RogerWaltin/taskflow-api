import {
  ConflictAppException,
  LastAdminException,
  NotFoundAppException,
} from '../common/errors/app.exception.js';
import { QueryFailedError } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PasswordHasher } from '../auth/password-hasher.service.js';
import { UnitOfWork } from '../database/unit-of-work.js';
import { UsersRepository } from './repositories/users.repository.js';
import { UserRole } from './user-role.enum.js';
import { UsersService } from './users.service.js';
import type { UserRecord } from './users.types.js';

const orgId = '11111111-1111-4111-8111-111111111111';

function makeUser(overrides: Partial<UserRecord> = {}): UserRecord {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    organizationId: orgId,
    email: 'member@example.com',
    name: 'Example Member',
    role: UserRole.MEMBER,
    isActive: true,
    createdAt: '2026-12-18T10:00:00.000Z',
    updatedAt: '2026-12-18T10:00:00.000Z',
    ...overrides,
  };
}

describe('UsersService.createUser', () => {
  let repository: {
    findByEmail: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
  let passwordHasher: { hash: ReturnType<typeof vi.fn> };
  let service: UsersService;

  beforeEach(() => {
    repository = {
      findByEmail: vi.fn().mockResolvedValue(null),
      create: vi.fn(async (_org: string, data: Record<string, unknown>) => ({
        ...makeUser(),
        email: data.email as string,
        name: data.name as string,
        role: data.role as UserRole,
      })),
    };
    passwordHasher = {
      hash: vi.fn().mockResolvedValue('$argon2id$encoded-hash'),
    };

    service = new UsersService(
      repository as unknown as UsersRepository,
      {} as UnitOfWork,
      passwordHasher as unknown as PasswordHasher,
    );
  });

  it('hashes the password, normalizes the email, and returns a safe DTO', async () => {
    const result = await service.createUser(orgId, {
      email: '  MEMBER@Example.com ',
      name: 'Example Member',
      role: UserRole.MANAGER,
      password: 'a-long-secure-passphrase',
    });

    expect(passwordHasher.hash).toHaveBeenCalledWith(
      'a-long-secure-passphrase',
    );
    expect(repository.create).toHaveBeenCalledWith(orgId, {
      email: 'member@example.com',
      name: 'Example Member',
      role: UserRole.MANAGER,
      passwordHash: '$argon2id$encoded-hash',
    });
    expect(result).not.toHaveProperty('passwordHash');
    expect(result.role).toBe(UserRole.MANAGER);
  });

  it('rejects a duplicate email with 409 before creating', async () => {
    repository.findByEmail.mockResolvedValue(makeUser());

    await expect(
      service.createUser(orgId, {
        email: 'member@example.com',
        name: 'Example Member',
        role: UserRole.MEMBER,
        password: 'a-long-secure-passphrase',
      }),
    ).rejects.toBeInstanceOf(ConflictAppException);

    expect(repository.create).not.toHaveBeenCalled();
  });

  it('propagates the unique-constraint race to the global filter (C5.5)', async () => {
    const driverError = Object.assign(new Error('duplicate key'), {
      code: '23505',
      constraint: 'users_email_uq',
    });
    repository.create.mockRejectedValue(
      new QueryFailedError('INSERT', [], driverError),
    );

    await expect(
      service.createUser(orgId, {
        email: 'member@example.com',
        name: 'Example Member',
        role: UserRole.MEMBER,
        password: 'a-long-secure-passphrase',
      }),
    ).rejects.toBeInstanceOf(QueryFailedError);
  });

  it('propagates unexpected database failures', async () => {
    repository.create.mockRejectedValue(new Error('connection lost'));

    await expect(
      service.createUser(orgId, {
        email: 'member@example.com',
        name: 'Example Member',
        role: UserRole.MEMBER,
        password: 'a-long-secure-passphrase',
      }),
    ).rejects.toThrow('connection lost');
  });
});

describe('UsersService.changeRole', () => {
  let repository: {
    lockOrganization: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    countActiveAdmins: ReturnType<typeof vi.fn>;
    updateRole: ReturnType<typeof vi.fn>;
  };
  let service: UsersService;

  beforeEach(() => {
    repository = {
      lockOrganization: vi.fn().mockResolvedValue(true),
      findById: vi.fn(),
      countActiveAdmins: vi.fn().mockResolvedValue(1),
      updateRole: vi.fn(async (_org: string, _id: string, role: UserRole) => ({
        ...makeUser({ role: UserRole.ADMIN }),
        role,
      })),
    };
    const unitOfWork = {
      run: vi.fn(
        async (
          work: (repos: { users: typeof repository }) => Promise<unknown>,
        ) => work({ users: repository }),
      ),
    };

    service = new UsersService(
      repository as unknown as UsersRepository,
      unitOfWork as unknown as UnitOfWork,
      {} as PasswordHasher,
    );
  });

  it('locks the organization before counting and updating', async () => {
    const target = makeUser({ role: UserRole.ADMIN });
    repository.findById.mockResolvedValue(target);
    repository.countActiveAdmins.mockResolvedValue(2);

    await service.changeRole(orgId, target.id, UserRole.MANAGER);

    const order = repository.lockOrganization.mock.invocationCallOrder[0];
    expect(order).toBeLessThan(
      repository.countActiveAdmins.mock.invocationCallOrder[0],
    );
    expect(order).toBeLessThan(
      repository.updateRole.mock.invocationCallOrder[0],
    );
  });

  it('cannot demote the only active ADMIN and persists nothing', async () => {
    const target = makeUser({ role: UserRole.ADMIN });
    repository.findById.mockResolvedValue(target);
    repository.countActiveAdmins.mockResolvedValue(1);

    await expect(
      service.changeRole(orgId, target.id, UserRole.MEMBER),
    ).rejects.toBeInstanceOf(LastAdminException);

    expect(repository.updateRole).not.toHaveBeenCalled();
  });

  it('can demote one ADMIN when another active ADMIN exists', async () => {
    const target = makeUser({ role: UserRole.ADMIN });
    repository.findById.mockResolvedValue(target);
    repository.countActiveAdmins.mockResolvedValue(2);

    const result = await service.changeRole(orgId, target.id, UserRole.MEMBER);

    expect(result.role).toBe(UserRole.MEMBER);
    expect(repository.updateRole).toHaveBeenCalledWith(
      orgId,
      target.id,
      UserRole.MEMBER,
    );
  });

  it('counts only active ADMINs (an inactive second ADMIN does not save the last active one)', async () => {
    const target = makeUser({ role: UserRole.ADMIN, isActive: true });
    repository.findById.mockResolvedValue(target);
    // The repository counts active ADMINs only, so the inactive ADMIN is
    // already excluded from this number.
    repository.countActiveAdmins.mockResolvedValue(1);

    await expect(
      service.changeRole(orgId, target.id, UserRole.MEMBER),
    ).rejects.toBeInstanceOf(LastAdminException);

    expect(repository.updateRole).not.toHaveBeenCalled();
  });

  it('allows demoting an inactive ADMIN (active count is unchanged)', async () => {
    const target = makeUser({ role: UserRole.ADMIN, isActive: false });
    repository.findById.mockResolvedValue(target);

    const result = await service.changeRole(orgId, target.id, UserRole.MEMBER);

    expect(result.role).toBe(UserRole.MEMBER);
    expect(repository.countActiveAdmins).not.toHaveBeenCalled();
  });

  it('changes a non-admin target without the last-admin check', async () => {
    const target = makeUser({ role: UserRole.MEMBER });
    repository.findById.mockResolvedValue(target);

    const result = await service.changeRole(orgId, target.id, UserRole.MANAGER);

    expect(result.role).toBe(UserRole.MANAGER);
    expect(repository.countActiveAdmins).not.toHaveBeenCalled();
  });

  it('returns 404 for a cross-tenant or missing target', async () => {
    repository.findById.mockResolvedValue(null);

    await expect(
      service.changeRole(orgId, 'missing-user-id', UserRole.MANAGER),
    ).rejects.toBeInstanceOf(NotFoundAppException);

    expect(repository.updateRole).not.toHaveBeenCalled();
  });

  it('returns 404 when the organization does not exist', async () => {
    repository.lockOrganization.mockResolvedValue(false);

    await expect(
      service.changeRole(orgId, 'some-user', UserRole.MEMBER),
    ).rejects.toBeInstanceOf(NotFoundAppException);
  });

  it('propagates database failures from inside the transaction', async () => {
    const target = makeUser({ role: UserRole.ADMIN });
    repository.findById.mockResolvedValue(target);
    repository.countActiveAdmins.mockRejectedValue(
      new Error('database unavailable'),
    );

    await expect(
      service.changeRole(orgId, target.id, UserRole.MEMBER),
    ).rejects.toThrow('database unavailable');

    expect(repository.updateRole).not.toHaveBeenCalled();
  });

  it('treats setting the current role as a no-op success', async () => {
    const target = makeUser({ role: UserRole.ADMIN });
    repository.findById.mockResolvedValue(target);

    const result = await service.changeRole(orgId, target.id, UserRole.ADMIN);

    expect(result.role).toBe(UserRole.ADMIN);
    expect(repository.countActiveAdmins).not.toHaveBeenCalled();
  });
});
