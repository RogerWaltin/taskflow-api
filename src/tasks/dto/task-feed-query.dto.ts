import { Transform } from 'class-transformer';
import { Allow, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';

export class TaskFeedQueryDto {
  @IsOptional()
  @IsUUID()
  projectId?: string;

  @Allow()
  status?: unknown;

  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? Number(value) : value))
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @IsOptional()
  @IsString()
  cursor?: string;
}
