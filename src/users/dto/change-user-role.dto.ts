import { IsEnum } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

import { UserRole } from '../user-role.enum.js';

export class ChangeUserRoleDto {
  @ApiProperty({ enum: UserRole, example: UserRole.MANAGER })
  @IsEnum(UserRole)
  role!: UserRole;
}
