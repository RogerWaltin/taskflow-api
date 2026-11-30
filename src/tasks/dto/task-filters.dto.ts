import { Transform } from 'class-transformer';
import {
  Allow,
  IsBoolean,
  IsInt,
  IsOptional,
  IsUUID,
  Min,
  Validate,
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';

@ValidatorConstraint({ name: 'unassignedConflictsWithAssignee', async: false })
class UnassignedAssigneeConflictConstraint implements ValidatorConstraintInterface {
  validate(_value: unknown, args: ValidationArguments): boolean {
    const filters = args.object as TaskFiltersDto;
    return !(filters.unassigned === true && filters.assigneeId !== undefined);
  }

  defaultMessage(): string {
    return 'assigneeId cannot be combined with unassigned=true';
  }
}

export class TaskFiltersDto {
  // The CSV pipes validate these raw values. @Allow retains them through
  // the global ValidationPipe whitelist without parsing them in this DTO.
  @Allow()
  status?: unknown;

  @Allow()
  priority?: unknown;

  @Allow()
  sort?: unknown;

  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  @Validate(UnassignedAssigneeConflictConstraint)
  unassigned?: boolean;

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
