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

import type { NotificationStatus } from '../../notifications/notifications.types.js';
import { OrganizationEntity } from './organization.entity.js';

/**
 * Database-backed idempotency log for notification delivery
 * (Phase 6 Checkpoint 6). One row per logical notification,
 * identified by the tenant-scoped `idempotencyKey`; the unique
 * constraint is what makes concurrent duplicate processing safe
 * across worker instances.
 *
 * `task_id` / `recipient_user_id` are plain uuid columns without
 * foreign keys on purpose: the log must survive deletion of the
 * task or user so a late duplicate delivery still resolves to the
 * existing row instead of failing on a foreign key.
 */
@Entity('notification_logs')
@Unique('notification_logs_org_idempotency_uq', [
  'organizationId',
  'idempotencyKey',
])
@Index('notification_logs_organization_id_task_id_idx', [
  'organizationId',
  'taskId',
])
@Check(
  'notification_logs_status_valid',
  `status IN ('processing', 'sent', 'failed')`,
)
export class NotificationLogEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @ManyToOne(() => OrganizationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'organization_id',
    referencedColumnName: 'id',
    foreignKeyConstraintName: 'notification_logs_organization_id_fk',
  })
  organization!: OrganizationEntity;

  @Column({ name: 'task_id', type: 'uuid' })
  taskId!: string;

  @Column({ name: 'recipient_user_id', type: 'uuid' })
  recipientUserId!: string;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 255 })
  idempotencyKey!: string;

  @Column({
    name: 'status',
    type: 'varchar',
    length: 16,
    default: 'processing',
  })
  status!: NotificationStatus;

  @Column({
    name: 'sent_at',
    type: 'timestamptz',
    precision: 3,
    nullable: true,
  })
  sentAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
