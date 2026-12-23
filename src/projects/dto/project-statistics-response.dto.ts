import { ApiProperty } from '@nestjs/swagger';

/**
 * Public shape of `GET /projects/:projectId/stats`. Counts are
 * produced by a PostgreSQL aggregate query; the cache status is
 * reported separately in the `X-Cache` header, never in this body.
 */
export class ProjectStatisticsResponseDto {
  @ApiProperty({ example: 100, description: 'Total tasks in the project.' })
  totalTasks!: number;

  @ApiProperty({ example: 20, description: 'Tasks with status TODO.' })
  todo!: number;

  @ApiProperty({ example: 30, description: 'Tasks with status IN_PROGRESS.' })
  inProgress!: number;

  @ApiProperty({ example: 10, description: 'Tasks with status IN_REVIEW.' })
  inReview!: number;

  @ApiProperty({ example: 40, description: 'Tasks with status DONE.' })
  done!: number;
}
