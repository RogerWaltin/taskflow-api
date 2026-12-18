import { ApiProperty } from '@nestjs/swagger';

import { UserRole } from '../user-role.enum.js';

export class UserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'member@example.com' })
  email!: string;

  @ApiProperty({ example: 'Example Member' })
  name!: string;

  @ApiProperty({ enum: UserRole, example: UserRole.MEMBER })
  role!: UserRole;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ example: '2026-12-18T10:00:00.000Z' })
  createdAt!: string;

  @ApiProperty({ example: '2026-12-18T10:00:00.000Z' })
  updatedAt!: string;
}
