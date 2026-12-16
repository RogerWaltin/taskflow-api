import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { IsNull, QueryFailedError, DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';

import { OrganizationEntity } from '../database/entities/organization.entity.js';
import { RefreshTokenEntity } from '../database/entities/refresh-token.entity.js';
import { UserEntity } from '../database/entities/user.entity.js';
import { UserRole } from '../users/user-role.enum.js';
import { AccessTokenService, type AccessTokenPayload } from './access-token.service.js';
import { PasswordHasher } from './password-hasher.service.js';
import { RefreshTokenService } from './refresh-token.service.js';
import type { RegisterDto } from './dto/register.dto.js';
import type { RegisterResponseDto } from './dto/register-response.dto.js';
import type { LoginDto } from './dto/login.dto.js';
import type { AccessTokenResponseDto } from './dto/access-token-response.dto.js';
import type { CurrentUserResponseDto } from './dto/current-user-response.dto.js';
import type { RefreshTokenDto } from './dto/refresh-token.dto.js';

interface PostgresConstraintError {
  code?: unknown;
  constraint?: unknown;
}

interface RefreshTokenPair {
  tokenType: 'Bearer';
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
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
    private readonly refreshTokenService: RefreshTokenService,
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
        const refreshTokens = manager.getRepository(RefreshTokenEntity);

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
        const pair = this.issueTokenPair(savedUser);
        const refresh = this.refreshTokenService.issue(savedUser.id);

        await refreshTokens.save(
          refreshTokens.create({
            id: refresh.id,
            userId: savedUser.id,
            familyId: refresh.familyId,
            tokenHash: this.refreshTokenService.hash(refresh.token),
            expiresAt: refresh.expiresAt,
            usedAt: null,
            revokedAt: null,
          }),
        );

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
          ...pair,
          refreshToken: refresh.token,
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

    const pair = this.issueTokenPair(user);
    const refresh = this.refreshTokenService.issue(user.id);
    await this.dataSource.getRepository(RefreshTokenEntity).save({
      id: refresh.id,
      userId: user.id,
      familyId: refresh.familyId,
      tokenHash: this.refreshTokenService.hash(refresh.token),
      expiresAt: refresh.expiresAt,
      usedAt: null,
      revokedAt: null,
    });

    return { ...pair, refreshToken: refresh.token };
  }

  async refresh(input: RefreshTokenDto): Promise<AccessTokenResponseDto> {
    const presentedToken = input.refreshToken;
    const claims = this.refreshTokenService.verify(presentedToken);
    const refreshRepository = this.dataSource.getRepository(RefreshTokenEntity);
    const stored = await refreshRepository.findOneBy({
      id: claims.jti,
      userId: claims.sub,
      familyId: claims.fam,
    });

    if (
      !stored ||
      !this.refreshTokenService.matches(presentedToken, stored.tokenHash) ||
      stored.expiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (stored.usedAt !== null || stored.revokedAt !== null) {
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedException('Refresh token reuse detected');
    }

    const user = await this.dataSource.getRepository(UserEntity).findOneBy({
      id: stored.userId,
      isActive: true,
    });
    if (!user) {
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedException('Authenticated account is unavailable');
    }

    const nextRefresh = this.refreshTokenService.issue(
      user.id,
      stored.familyId,
    );
    const nextPair = this.issueTokenPair(user);

    const rotated = await this.dataSource.transaction(async (manager) => {
      const tokens = manager.getRepository(RefreshTokenEntity);
      const result = await tokens.update(
        {
          id: stored.id,
          usedAt: IsNull(),
          revokedAt: IsNull(),
        },
        { usedAt: new Date() },
      );

      if (result.affected !== 1) {
        return false;
      }

      await tokens.save(
        tokens.create({
          id: nextRefresh.id,
          userId: user.id,
          familyId: stored.familyId,
          tokenHash: this.refreshTokenService.hash(nextRefresh.token),
          expiresAt: nextRefresh.expiresAt,
          usedAt: null,
          revokedAt: null,
        }),
      );

      return true;
    });

    if (!rotated) {
      // This is deliberately outside the failed rotation transaction. A
      // thrown exception inside that transaction would roll back the family
      // revocation and leave the winner's replacement token usable.
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedException('Refresh token reuse detected');
    }

    return { ...nextPair, refreshToken: nextRefresh.token };
  }

  async logout(input: RefreshTokenDto): Promise<void> {
    try {
      const claims = this.refreshTokenService.verify(input.refreshToken);
      const stored = await this.dataSource
        .getRepository(RefreshTokenEntity)
        .findOneBy({
          id: claims.jti,
          userId: claims.sub,
          familyId: claims.fam,
        });

      if (
        stored &&
        this.refreshTokenService.matches(input.refreshToken, stored.tokenHash)
      ) {
        await this.revokeFamily(stored.familyId);
      }
    } catch {
      // Logout is intentionally idempotent: invalid, unknown, and already
      // revoked tokens all receive the same 204 response.
    }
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

  private issueTokenPair(
    user: Pick<UserEntity, 'id' | 'organizationId' | 'role'>,
  ): Omit<RefreshTokenPair, 'refreshToken'> {
    return this.accessTokenService.issue(user);
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.dataSource.getRepository(RefreshTokenEntity).update(
      { familyId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }
}
