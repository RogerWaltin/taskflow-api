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

import type { TaskPriority, TaskStatus } from '../../tasks/tasks.types.js';
import { ProjectEntity } from './project.entity.js';
import { UserEntity } from './user.entity.js';

@Entity('tasks')
@Unique('tasks_organization_id_project_id_number_uq', [
  'organizationId',
  'projectId',
  'number',
])
@Index('tasks_organization_id_project_id_created_at_idx', [
  'organizationId',
  'projectId',
  'createdAt',
  'id',
])
@Index('tasks_organization_id_project_id_status_idx', [
  'organizationId',
  'projectId',
  'status',
  'number',
])
@Index('tasks_organization_id_project_id_priority_idx', [
  'organizationId',
  'projectId',
  'priorityRank',
  'number',
])
@Index(
  'tasks_organization_id_assignee_id_idx',
  ['organizationId', 'projectId', 'assigneeId'],
  { where: '"assignee_id" IS NOT NULL' },
)
@Index('tasks_organization_id_due_date_idx', [
  'organizationId',
  'projectId',
  'dueDate',
])
@Check('tasks_number_positive', 'number > 0')
@Check('tasks_title_not_blank', `btrim(title) <> ''`)
@Check(
  'tasks_status_valid',
  `status IN ('TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE')`,
)
@Check(
  'tasks_priority_valid',
  `priority IS NULL OR priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')`,
)
export class TaskEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @Column({ name: 'project_id', type: 'uuid' })
  projectId!: string;

  @ManyToOne(() => ProjectEntity, { onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn([
    {
      name: 'organization_id',
      referencedColumnName: 'organizationId',
      foreignKeyConstraintName: 'tasks_organization_id_project_id_fk',
    },
    { name: 'project_id', referencedColumnName: 'id' },
  ])
  project!: ProjectEntity;

  @Column({ name: 'number', type: 'integer' })
  number!: number;

  @Column({ name: 'title', type: 'varchar', length: 200 })
  title!: string;

  @Column({
    name: 'description',
    type: 'varchar',
    length: 10000,
    nullable: true,
  })
  description!: string | null;

  @Column({ name: 'status', type: 'varchar', length: 16, default: 'TODO' })
  status!: TaskStatus;

  @Column({ name: 'priority', type: 'varchar', length: 16, nullable: true })
  priority!: TaskPriority | null;

  @Column({
    name: 'priority_rank',
    type: 'smallint',
    asExpression: `(CASE priority WHEN 'LOW' THEN 1 WHEN 'MEDIUM' THEN 2 WHEN 'HIGH' THEN 3 WHEN 'URGENT' THEN 4 ELSE 0 END)::smallint`,
    generatedType: 'STORED',
    select: false,
  })
  priorityRank!: number;

  @Column({ name: 'assignee_id', type: 'uuid', nullable: true })
  assigneeId!: string | null;

  @ManyToOne(() => UserEntity, {
    nullable: true,
    onDelete: 'SET NULL',
    onUpdate: 'CASCADE',
  })
  @JoinColumn([
    {
      name: 'organization_id',
      referencedColumnName: 'organizationId',
      foreignKeyConstraintName: 'tasks_organization_id_assignee_id_fk',
    },
    { name: 'assignee_id', referencedColumnName: 'id' },
  ])
  assignee!: UserEntity | null;

  // Nullable: tasks created before authenticated creator attribution
  // have no creator, and deleting a user must not delete their tasks.
  // Composite FK (organization_id, created_by_id) like the assignee FK,
  // so the creator must be in the task's organization; the migration's
  // column-list ON DELETE SET NULL (created_by_id) can never clear
  // organization_id.
  @Column({ name: 'created_by_id', type: 'uuid', nullable: true })
  createdById!: string | null;

  @ManyToOne(() => UserEntity, {
    nullable: true,
    onDelete: 'SET NULL',
    onUpdate: 'CASCADE',
  })
  @JoinColumn([
    {
      name: 'organization_id',
      referencedColumnName: 'organizationId',
      foreignKeyConstraintName: 'tasks_created_by_id_fk',
    },
    { name: 'created_by_id', referencedColumnName: 'id' },
  ])
  createdBy!: UserEntity | null;

  @Column({ name: 'due_date', type: 'timestamptz', nullable: true })
  dueDate!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
