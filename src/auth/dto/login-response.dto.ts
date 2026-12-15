import { ApiProperty } from '@nestjs/swagger';
import { AccessTokenResponseDto } from './access-token-response.dto.js';

export class LoginResponseDto extends AccessTokenResponseDto {
  @ApiProperty({ example: 'Bearer' })
  declare tokenType: 'Bearer';
}
