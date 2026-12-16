import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class RefreshTokenDto {
  @ApiProperty({
    description:
      'Refresh token returned by registration, login, or the previous refresh.',
  })
  @IsString()
  @MinLength(1)
  refreshToken!: string;
}
