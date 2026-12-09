import { ApiProperty } from '@nestjs/swagger';
import type { TaskPriority, TaskStatus } from '../tasks.types.js';

export class TaskResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  projectId!: string;

  @ApiProperty({ example: 42, minimum: 1 })
  number!: number;

  @ApiProperty({ example: 'CORE-42' })
  key!: string;

  @ApiProperty({ example: 'Implement task feed' })
  title!: string;

  @ApiProperty({ nullable: true, example: 'Add cursor pagination.' })
  description!: string | null;

  @ApiProperty({ enum: ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'] })
  status!: TaskStatus;

  @ApiProperty({ enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], nullable: true })
  priority!: TaskPriority | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  assigneeId!: string | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  dueDate!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}
