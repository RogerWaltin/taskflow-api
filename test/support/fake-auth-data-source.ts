import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';

import { OrganizationEntity } from '../../src/database/entities/organization.entity.js';
import { RefreshTokenEntity } from '../../src/database/entities/refresh-token.entity.js';
import { UserEntity } from '../../src/database/entities/user.entity.js';

interface StoredUser {
  id: string;
  organizationId: string;
  email: string;
  name: string;
  passwordHash: string;
  role: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredRefreshToken {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
}

function isNullSentinel(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { type?: unknown }).type === 'isNull'
  );
}

/**
 * Minimal stateful TypeORM DataSource fake for fast HTTP-level auth tests.
 * It keeps users and refresh-token rows in Maps so register → login →
 * refresh → me flows behave like the real services, without PostgreSQL.
 * Test support only; it is never wired into production modules.
 */
export function createFakeAuthDataSource(): FakeAuthDataSource {
  const usersByEmail = new Map<string, StoredUser>();
  const usersById = new Map<string, StoredUser>();
  const refreshTokens = new Map<string, StoredRefreshToken>();

  function matchesUser(
    user: StoredUser,
    criteria: Record<string, unknown>,
  ): boolean {
    return Object.entries(criteria).every(([key, value]) => {
      if (key === 'isActive') return user.isActive === value;
      return (user as unknown as Record<string, unknown>)[key] === value;
    });
  }

  const organizationRepository = {
    create: (value: Record<string, unknown>) => value,
    save: async (value: Record<string, unknown>) => ({
      ...value,
      id: (value.id as string) ?? randomUUID(),
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
  };

  const userRepository = {
    create: (value: Record<string, unknown>) => value,
    save: async (value: Record<string, unknown>) => {
      const now = new Date();
      const stored: StoredUser = {
        id: (value.id as string) ?? randomUUID(),
        organizationId: value.organizationId as string,
        email: value.email as string,
        name: value.name as string,
        passwordHash: value.passwordHash as string,
        role: value.role as string,
        isActive: value.isActive as boolean,
        createdAt: (value.createdAt as Date) ?? now,
        updatedAt: now,
      };
      usersByEmail.set(stored.email, stored);
      usersById.set(stored.id, stored);
      return stored;
    },
    findOneBy: async (criteria: Record<string, unknown>) => {
      if (typeof criteria.email === 'string') {
        return usersByEmail.get(criteria.email) ?? null;
      }
      return (
        [...usersById.values()].find((user) => matchesUser(user, criteria)) ??
        null
      );
    },
    createQueryBuilder: () => {
      let params: Record<string, unknown> = {};
      const chain = {
        addSelect: () => chain,
        where: (_sql: string, values: Record<string, unknown>) => {
          params = values;
          return chain;
        },
        getOne: async () =>
          typeof params.email === 'string'
            ? (usersByEmail.get(params.email) ?? null)
            : null,
      };
      return chain;
    },
  };

  const refreshTokenRepository = {
    create: (value: Record<string, unknown>) => value,
    save: async (value: StoredRefreshToken) => {
      refreshTokens.set(value.id, { ...value });
      return value;
    },
    findOneBy: async (criteria: Record<string, unknown>) => {
      const stored = refreshTokens.get(criteria.id as string);
      if (!stored) return null;
      if (
        stored.userId !== criteria.userId ||
        stored.familyId !== criteria.familyId
      ) {
        return null;
      }
      return { ...stored };
    },
    update: async (
      criteria: Record<string, unknown>,
      partial: Record<string, unknown>,
    ) => {
      let affected = 0;
      for (const stored of refreshTokens.values()) {
        if (typeof criteria.familyId === 'string') {
          if (
            stored.familyId === criteria.familyId &&
            stored.revokedAt === null &&
            isNullSentinel(criteria.revokedAt)
          ) {
            stored.revokedAt = partial.revokedAt as Date;
            affected += 1;
          }
        } else if (
          stored.id === criteria.id &&
          stored.usedAt === null &&
          stored.revokedAt === null
        ) {
          stored.usedAt = partial.usedAt as Date;
          affected += 1;
        }
      }
      return { affected };
    },
  };

  function repositoryFor(entity: unknown) {
    if (entity === OrganizationEntity) return organizationRepository;
    if (entity === UserEntity) return userRepository;
    if (entity === RefreshTokenEntity) return refreshTokenRepository;
    throw new Error('Unexpected entity in fake auth data source');
  }

  return {
    isInitialized: false,
    manager: {},
    destroy: async () => undefined,
    getRepository: repositoryFor,
    transaction: async (work: (manager: unknown) => unknown) =>
      work({ getRepository: repositoryFor }),
    // Test-only accessors (not part of DataSource).
    __usersByEmail: usersByEmail,
  } as unknown as FakeAuthDataSource;
}

export type FakeAuthDataSource = DataSource & {
  __usersByEmail: Map<string, StoredUser>;
};
