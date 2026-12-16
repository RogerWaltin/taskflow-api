import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { QueryFailedError, DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';

import { OrganizationEntity } from '../database/entities/organization.entity.js';
import { UserEntity } from '../database/entities/user.entity.js';
import { UserRole } from '../users/user-role.enum.js';
import { AccessTokenService, type AccessTokenPayload } from './access-token.service.js';
import { PasswordHasher } from './password-hasher.service.js';
import type { RegisterDto } from './dto/register.dto.js';
import type { RegisterResponseDto } from './dto/register-response.dto.js';
import type { LoginDto } from './dto/login.dto.js';
import type { AccessTokenResponseDto } from './dto/access-token-response.dto.js';
import type { CurrentUserResponseDto } from './dto/current-user-response.dto.js';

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
    driverError.code === '23505' && driverError.constraint === 'users_email_uq'
  );
}

function toSlugBase(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

@Injectable()
export class AuthService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly passwordHasher: PasswordHasher,
    private readonly accessTokenService: AccessTokenService,
  ) {}

  async register(input: RegisterDto): Promise<RegisterResponseDto> {
    const email = input.email.trim().toLowerCase();
    const passwordHash = await this.passwordHasher.hash(input.password);
    const slugBase = toSlugBase(input.organizationName) || 'organization';
    const slug = `${slugBase}-${randomUUID()}`;

    try {
      return await this.dataSource.transaction(async (manager) => {
        const users = manager.getRepository(UserEntity);
        const organizations = manager.getRepository(OrganizationEntity);

        const existingUser = await users.findOneBy({ email });
        if (existingUser) {
          throw new ConflictException(
            'An account with this email already exists',
          );
        }

        const organization = organizations.create({
          name: input.organizationName,
          slug,
        });
        const savedOrganization = await organizations.save(organization);

        const user = users.create({
          organizationId: savedOrganization.id,
          email,
          name: input.name,
          passwordHash,
          role: UserRole.ADMIN,
          isActive: true,
        });
        const savedUser = await users.save(user);

        // Explicit mapping prevents passwordHash and entity internals escaping.
        return {
          organization: {
            id: savedOrganization.id,
            name: savedOrganization.name,
            slug: savedOrganization.slug,
          },
          user: {
            id: savedUser.id,
            email: savedUser.email,
            name: savedUser.name,
            role: savedUser.role,
            organizationId: savedUser.organizationId,
            createdAt: savedUser.createdAt.toISOString(),
          },
          ...this.accessTokenService.issue(savedUser),
        };
      });
    } catch (error) {
      if (isEmailUniqueViolation(error)) {
        throw new ConflictException(
          'An account with this email already exists',
        );
      }
      throw error;
    }
  }

  async login(input: LoginDto): Promise<AccessTokenResponseDto> {
    const email = input.email.trim().toLowerCase();
    const user = await this.dataSource
      .getRepository(UserEntity)
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email })
      .getOne();

    if (!user) {
      await this.passwordHasher.verifyDummy(input.password);
      throw new UnauthorizedException('Invalid credentials');
    }

    // Legacy inactive accounts may have a non-Argon2 sentinel hash. Use the
    // same dummy verification as an unknown email instead of parsing it.
    if (!user.isActive) {
      await this.passwordHasher.verifyDummy(input.password);
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordMatches = await this.passwordHasher.verify(
      user.passwordHash,
      input.password,
    );

    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return this.accessTokenService.issue(user);
  }

  async getCurrentUser(
    identity: AccessTokenPayload,
  ): Promise<CurrentUserResponseDto> {
    const user = await this.dataSource.getRepository(UserEntity).findOneBy({
      id: identity.sub,
      organizationId: identity.org,
      isActive: true,
    });

    if (!user) {
      throw new UnauthorizedException('Authenticated account is unavailable');
    }

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      organizationId: user.organizationId,
      createdAt: user.createdAt.toISOString(),
    };
  }
}
