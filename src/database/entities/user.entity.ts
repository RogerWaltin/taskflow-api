import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

import { UserRole } from '../../users/user-role.enum.js';
import { OrganizationEntity } from './organization.entity.js';

@Entity('users')
@Unique('users_email_uq', ['email'])
@Unique('users_organization_id_email_uq', ['organizationId', 'email'])
@Unique('users_organization_id_id_uq', ['organizationId', 'id'])
@Check('users_email_not_blank', `btrim(email) <> ''`)
@Check('users_email_normalized', `email = lower(btrim(email))`)
@Check('users_name_not_blank', `btrim(name) <> ''`)
@Check('users_role_valid', `role IN ('ADMIN', 'MANAGER', 'MEMBER')`)
export class UserEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @ManyToOne(() => OrganizationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'organization_id',
    referencedColumnName: 'id',
    foreignKeyConstraintName: 'users_organization_id_fk',
  })
  organization!: OrganizationEntity;

  @Column({ name: 'email', type: 'varchar', length: 320 })
  email!: string;

  @Column({ name: 'name', type: 'varchar', length: 120 })
  name!: string;

  @Column({
    name: 'password_hash',
    type: 'varchar',
    length: 255,
    default: '!legacy-account-disabled!',
    select: false,
  })
  passwordHash!: string;

  @Column({
    name: 'role',
    type: 'varchar',
    length: 16,
    default: UserRole.MEMBER,
  })
  role!: UserRole;

  @Column({ name: 'is_active', type: 'boolean', default: false })
  isActive!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
