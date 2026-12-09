import { ApiProperty } from '@nestjs/swagger';
import type { ProjectStatus } from '../projects.types.js';

export class ProjectResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Project identifier.' })
  id!: string;

  @ApiProperty({ example: 'CORE', description: 'Unique project key.' })
  key!: string;

  @ApiProperty({ example: 'Core Platform' })
  name!: string;

  @ApiProperty({ nullable: true, example: 'Shared platform work.' })
  description!: string | null;

  @ApiProperty({ enum: ['ACTIVE', 'ARCHIVED'] })
  status!: ProjectStatus;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}
