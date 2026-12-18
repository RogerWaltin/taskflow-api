import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { QueryFailedError } from 'typeorm';

import { UnitOfWork } from '../database/unit-of-work.js';
import type { PaginatedResponseDto } from '../common/pagination.js';
import { toPaginatedResponse } from '../common/pagination.js';
import { PasswordHasher } from '../auth/password-hasher.service.js';
import type { CreateUserDto } from './dto/create-user.dto.js';
import type { UserResponseDto } from './dto/user-response.dto.js';
import { toUserResponse } from './users.mapper.js';
import { UsersRepository } from './repositories/users.repository.js';
import { UserRole } from './user-role.enum.js';
import type { UserListQuery, UserRecord } from './users.types.js';

interface PostgresConstraintError {
  code?: unknown;
  constraint?: unknown;
}

function isEmailUniqueViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) {
    return false;
  }

  const driverError = error.driverError as PostgresConstraintError;
  return (
    driverError.code === '23505' &&
    (driverError.constraint === 'users_email_uq' ||
      driverError.constraint === 'users_organization_id_email_uq')
  );
}

@Injectable()
export class UsersService {
  constructor(
    @Inject(UsersRepository)
    private readonly usersRepository: UsersRepository,
    @Inject(UnitOfWork)
    private readonly unitOfWork: UnitOfWork,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async createUser(
    orgId: string,
    input: CreateUserDto,
  ): Promise<UserResponseDto> {
    const email = input.email.trim().toLowerCase();
    const passwordHash = await this.passwordHasher.hash(input.password);

    const existing = await this.usersRepository.findByEmail(email);
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    try {
      const created = await this.usersRepository.create(orgId, {
        email,
        name: input.name,
        role: input.role,
        passwordHash,
      });
      return toUserResponse(created);
    } catch (error) {
      if (isEmailUniqueViolation(error)) {
        throw new ConflictException(
          'An account with this email already exists',
        );
      }
      throw error;
    }
  }

  async fetchUser(orgId: string, userId: string): Promise<UserResponseDto> {
    const user = await this.usersRepository.findById(orgId, userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return toUserResponse(user);
  }

  async fetchUsers(
    orgId: string,
    query: UserListQuery,
  ): Promise<PaginatedResponseDto<UserResponseDto>> {
    const { items, total } = await this.usersRepository.list(orgId, query);

    return toPaginatedResponse(items.map(toUserResponse), total, query);
  }

  async changeRole(
    orgId: string,
    userId: string,
    newRole: UserRole,
  ): Promise<UserResponseDto> {
    const updated: UserRecord = await this.unitOfWork.run(async ({ users }) => {
      // The organization row is the serialization point: every concurrent
      // role change in this organization waits for this lock before it may
      // count administrators or write a new role.
      const organizationLocked = await users.lockOrganization(orgId);
      if (!organizationLocked) {
        throw new NotFoundException('User not found');
      }

      const target = await users.findById(orgId, userId);
      if (!target) {
        throw new NotFoundException('User not found');
      }

      const removesAdmin =
        target.role === UserRole.ADMIN &&
        target.isActive &&
        newRole !== UserRole.ADMIN;

      if (removesAdmin) {
        const activeAdmins = await users.countActiveAdmins(orgId);
        if (activeAdmins <= 1) {
          throw new ConflictException(
            'Cannot demote the last active administrator of this organization',
          );
        }
      }

      const saved = await users.updateRole(orgId, userId, newRole);
      if (!saved) {
        throw new NotFoundException('User not found');
      }

      return saved;
    });

    return toUserResponse(updated);
  }
}
