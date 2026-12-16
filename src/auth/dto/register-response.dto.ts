import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '../../users/user-role.enum.js';
import { AccessTokenResponseDto } from './access-token-response.dto.js';

export class RegisterResponseDto extends AccessTokenResponseDto {
  @ApiProperty({
    example: {
      id: '8f2c2b2b-7e91-4cb6-91c2-3e7a9b0d1f21',
      name: 'Acme Corporation',
      slug: 'acme-corporation-8f2c2b2b',
    },
  })
  organization!: {
    id: string;
    name: string;
    slug: string;
  };

  @ApiProperty({
    example: {
      id: '8f2c2b2b-7e91-4cb6-91c2-3e7a9b0d1f22',
      email: 'roger@example.com',
      name: 'Roger Waltin',
      role: UserRole.ADMIN,
      organizationId: '8f2c2b2b-7e91-4cb6-91c2-3e7a9b0d1f21',
      createdAt: '2026-12-14T10:00:00.000Z',
    },
  })
  user!: {
    id: string;
    email: string;
    name: string;
    role: UserRole;
    organizationId: string;
    createdAt: string;
  };
}
