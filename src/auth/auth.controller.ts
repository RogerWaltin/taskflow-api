import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { RegisterResponseDto } from './dto/register-response.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { LoginResponseDto } from './dto/login-response.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { AccessTokenResponseDto } from './dto/access-token-response.dto.js';
import { Public } from './public.decorator.js';
import { CurrentUser } from './current-user.decorator.js';
import type { AccessTokenPayload } from './access-token.service.js';
import { CurrentUserResponseDto } from './dto/current-user-response.dto.js';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Register an organization and its first administrator',
  })
  @ApiCreatedResponse({ type: RegisterResponseDto })
  register(@Body() input: RegisterDto): Promise<RegisterResponseDto> {
    return this.authService.register(input);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate and issue an access/refresh pair' })
  @ApiOkResponse({ type: LoginResponseDto })
  login(@Body() input: LoginDto): Promise<LoginResponseDto> {
    return this.authService.login(input);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rotate a refresh token and issue a new token pair',
  })
  @ApiOkResponse({ type: AccessTokenResponseDto })
  refresh(@Body() input: RefreshTokenDto): Promise<AccessTokenResponseDto> {
    return this.authService.refresh(input);
  }

  @Public()
  @SkipThrottle()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke the refresh-token family' })
  @ApiNoContentResponse({ description: 'Logout is idempotent.' })
  async logout(@Body() input: RefreshTokenDto): Promise<void> {
    await this.authService.logout(input);
  }

  @SkipThrottle()
  @Get('me')
  @ApiBearerAuth('access-token')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Return the authenticated user profile' })
  @ApiOkResponse({ type: CurrentUserResponseDto })
  me(
    @CurrentUser() identity: AccessTokenPayload,
  ): Promise<CurrentUserResponseDto> {
    return this.authService.getCurrentUser(identity);
  }
}
