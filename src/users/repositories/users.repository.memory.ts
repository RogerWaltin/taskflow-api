import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { paginateItems } from '../../common/pagination.js';
import { UserRole } from '../user-role.enum.js';
import type { NewUser, UserListQuery, UserRecord } from '../users.types.js';
import { UsersRepository } from './users.repository.js';

@Injectable()
export class InMemoryUsersRepository extends UsersRepository {
  private readonly users = new Map<string, UserRecord>();

  async create(orgId: string, data: NewUser): Promise<UserRecord> {
    const now = new Date().toISOString();

    const user: UserRecord = {
      id: randomUUID(),
      organizationId: orgId,
      email: data.email,
      name: data.name,
      role: data.role,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    this.users.set(user.id, user);
    return user;
  }

  async findById(orgId: string, id: string): Promise<UserRecord | null> {
    const user = this.users.get(id) ?? null;

    if (!user || user.organizationId !== orgId) {
      return null;
    }

    return user;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    return (
      [...this.users.values()].find((user) => user.email === email) ?? null
    );
  }

  async list(orgId: string, query: UserListQuery) {
    const matching = [...this.users.values()]
      .filter((user) => user.organizationId === orgId)
      .sort((a, b) => {
        const byCreated = Date.parse(b.createdAt) - Date.parse(a.createdAt);
        return byCreated !== 0 ? byCreated : a.id.localeCompare(b.id);
      });

    return paginateItems(matching, query);
  }

  async updateRole(
    orgId: string,
    id: string,
    role: UserRole,
  ): Promise<UserRecord | null> {
    const user = await this.findById(orgId, id);

    if (!user || user.role === role) {
      return user;
    }

    const updated: UserRecord = {
      ...user,
      role,
      updatedAt: new Date().toISOString(),
    };

    this.users.set(id, updated);
    return updated;
  }

  async lockOrganization(_orgId: string): Promise<boolean> {
    // The in-memory store has no organization rows or row locks; the
    // fast-test unit of work runs callbacks on a single instance instead.
    return true;
  }

  async countActiveAdmins(orgId: string): Promise<number> {
    return [...this.users.values()].filter(
      (user) =>
        user.organizationId === orgId &&
        user.role === UserRole.ADMIN &&
        user.isActive,
    ).length;
  }

  /** Test helper: insert a user with full control over role/active state. */
  seedUser(user: UserRecord): UserRecord {
    this.users.set(user.id, user);
    return user;
  }
}
