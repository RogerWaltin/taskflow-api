import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';

import { OrganizationEntity } from '../../database/entities/organization.entity.js';
import { UserEntity } from '../../database/entities/user.entity.js';
import type { PaginatedResult } from '../../common/pagination.js';
import type { UserRole } from '../user-role.enum.js';
import type { NewUser, UserListQuery, UserRecord } from '../users.types.js';
import { UsersRepository } from './users.repository.js';

function toUserRecord(entity: UserEntity): UserRecord {
  return {
    id: entity.id,
    organizationId: entity.organizationId,
    email: entity.email,
    name: entity.name,
    role: entity.role,
    isActive: entity.isActive,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  };
}

@Injectable()
export class PostgresUsersRepository extends UsersRepository {
  constructor(
    @InjectDataSource()
    private readonly source: DataSource | EntityManager,
  ) {
    super();
  }

  private get manager(): EntityManager {
    return 'manager' in this.source ? this.source.manager : this.source;
  }

  private get repository() {
    return this.manager.getRepository(UserEntity);
  }

  async create(orgId: string, data: NewUser): Promise<UserRecord> {
    const saved = await this.repository.save(
      this.repository.create({
        organizationId: orgId,
        email: data.email,
        name: data.name,
        passwordHash: data.passwordHash,
        role: data.role,
        isActive: true,
      }),
    );

    const persisted = await this.repository.findOneByOrFail({
      id: saved.id,
      organizationId: orgId,
    });

    return toUserRecord(persisted);
  }

  async findById(orgId: string, id: string): Promise<UserRecord | null> {
    const entity = await this.repository.findOneBy({
      id,
      organizationId: orgId,
    });

    return entity ? toUserRecord(entity) : null;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const entity = await this.repository.findOneBy({ email });

    return entity ? toUserRecord(entity) : null;
  }

  async list(
    orgId: string,
    query: UserListQuery,
  ): Promise<PaginatedResult<UserRecord>> {
    const [entities, total] = await this.repository
      .createQueryBuilder('user')
      .where('user.organizationId = :orgId', { orgId })
      .addOrderBy('user.createdAt', 'DESC')
      .addOrderBy('user.id', 'ASC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();

    return { items: entities.map(toUserRecord), total };
  }

  async updateRole(
    orgId: string,
    id: string,
    role: UserRole,
  ): Promise<UserRecord | null> {
    const entity = await this.repository.findOneBy({
      id,
      organizationId: orgId,
    });

    if (!entity || entity.role === role) {
      return entity ? toUserRecord(entity) : null;
    }

    entity.role = role;
    await this.repository.save(entity);

    const persisted = await this.repository.findOneByOrFail({
      id,
      organizationId: orgId,
    });

    return toUserRecord(persisted);
  }

  async lockOrganization(orgId: string): Promise<boolean> {
    const organization = await this.manager
      .getRepository(OrganizationEntity)
      .findOne({
        where: { id: orgId },
        lock: { mode: 'pessimistic_write' },
      });

    return organization !== null;
  }

  async countActiveAdmins(orgId: string): Promise<number> {
    return this.repository.countBy({
      organizationId: orgId,
      role: 'ADMIN' as UserRole,
      isActive: true,
    });
  }
}
