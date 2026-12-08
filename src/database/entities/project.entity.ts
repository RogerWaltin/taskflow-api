import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

import type { ProjectStatus } from '../../projects/projects.types.js';
import { OrganizationEntity } from './organization.entity.js';

@Entity('projects')
@Unique('projects_organization_id_id_uq', ['organizationId', 'id'])
@Unique('projects_organization_id_key_uq', ['organizationId', 'key'])
@Index('projects_organization_id_created_at_idx', [
  'organizationId',
  'createdAt',
  'id',
])
@Index('projects_organization_id_status_created_at_idx', [
  'organizationId',
  'status',
  'createdAt',
  'id',
])
@Index('projects_organization_id_key_idx', ['organizationId', 'key'])
@Check('projects_key_format', `"key" ~ '^[A-Z][A-Z0-9]{1,4}$'`)
@Check('projects_name_not_blank', `btrim(name) <> ''`)
@Check('projects_status_valid', `status IN ('ACTIVE', 'ARCHIVED')`)
@Check('projects_next_task_number_positive', 'next_task_number > 0')
export class ProjectEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @ManyToOne(() => OrganizationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'organization_id',
    referencedColumnName: 'id',
    foreignKeyConstraintName: 'projects_organization_id_fk',
  })
  organization!: OrganizationEntity;

  @Column({ name: 'key', type: 'varchar', length: 5 })
  key!: string;

  @Column({ name: 'name', type: 'varchar', length: 120 })
  name!: string;

  @Column({
    name: 'description',
    type: 'varchar',
    length: 2000,
    nullable: true,
  })
  description!: string | null;

  @Column({ name: 'status', type: 'varchar', length: 16, default: 'ACTIVE' })
  status!: ProjectStatus;

  @Column({ name: 'next_task_number', type: 'integer', default: 1 })
  nextTaskNumber!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
