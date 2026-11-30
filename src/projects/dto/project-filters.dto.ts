import { Transform } from 'class-transformer';
import { Allow, IsInt, IsOptional, Min } from 'class-validator';

export class ProjectFiltersDto {
  // These raw query values are parsed by parameter-specific custom pipes.
  // @Allow keeps them on the DTO under the global whitelist validation.
  @Allow()
  status?: unknown;

  @Allow()
  sort?: unknown;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? Number(value) : value))
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? Number(value) : value))
  @IsInt()
  @Min(1)
  limit?: number;
}
