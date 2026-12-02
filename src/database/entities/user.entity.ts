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

import { OrganizationEntity } from './organization.entity.js';

@Entity('users')
@Unique('users_organization_id_email_uq', ['organizationId', 'email'])
@Unique('users_organization_id_id_uq', ['organizationId', 'id'])
@Check('users_email_not_blank', `btrim(email) <> ''`)
@Check('users_email_normalized', `email = lower(btrim(email))`)
@Check('users_name_not_blank', `btrim(name) <> ''`)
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

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
