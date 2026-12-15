import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { RegisterResponseDto } from './dto/register-response.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { AccessTokenResponseDto } from './dto/access-token-response.dto.js';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Register an organization and its first administrator',
  })
  @ApiCreatedResponse({ type: RegisterResponseDto })
  register(@Body() input: RegisterDto): Promise<RegisterResponseDto> {
    return this.authService.register(input);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate and issue an access token' })
  @ApiOkResponse({ type: AccessTokenResponseDto })
  login(@Body() input: LoginDto): Promise<AccessTokenResponseDto> {
    return this.authService.login(input);
  }
}
