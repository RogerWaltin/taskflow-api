import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import type { AccessTokenPayload } from '../auth/access-token.service.js';
import type { PaginatedResponseDto } from '../common/pagination.js';
import { PaginationOptionsPipe } from '../common/pipes/pagination-options.pipe.js';
import { UserRole } from './user-role.enum.js';
import { ChangeUserRoleDto } from './dto/change-user-role.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UserFiltersDto } from './dto/user-filters.dto.js';
import { UserResponseDto } from './dto/user-response.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('Users')
@ApiBearerAuth('access-token')
@SkipThrottle()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Roles(UserRole.ADMIN)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a user in the administrator organization' })
  @ApiCreatedResponse({ type: UserResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid request body.' })
  @ApiConflictResponse({ description: 'Email already exists.' })
  createUser(
    @CurrentUser() user: AccessTokenPayload,
    @Body() payload: CreateUserDto,
  ): Promise<UserResponseDto> {
    return this.usersService.createUser(user.org, payload);
  }

  @Get()
  @ApiOperation({
    summary: 'List users in the authenticated organization',
  })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    example: 20,
    description: 'Defaults to DEFAULT_PAGE_SIZE; capped by MAX_PAGE_SIZE.',
  })
  @ApiOkResponse({ description: 'Paginated user results.' })
  fetchUsers(
    @CurrentUser() user: AccessTokenPayload,
    @Query(PaginationOptionsPipe) filters: UserFiltersDto,
  ): Promise<PaginatedResponseDto<UserResponseDto>> {
    return this.usersService.fetchUsers(user.org, {
      page: filters.page ?? 1,
      limit: filters.limit ?? 20,
    });
  }

  @Get(':userId')
  @ApiOperation({ summary: 'Get a user by ID' })
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiBadRequestResponse({ description: 'The user ID is not a UUIDv4.' })
  @ApiNotFoundResponse({
    description: 'User not found in this organization.',
  })
  fetchUser(
    @CurrentUser() user: AccessTokenPayload,
    @Param('userId', new ParseUUIDPipe({ version: '4' })) userId: string,
  ): Promise<UserResponseDto> {
    return this.usersService.fetchUser(user.org, userId);
  }

  @Roles(UserRole.ADMIN)
  @Patch(':userId/role')
  @ApiOperation({ summary: 'Change a user role' })
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid user ID or role.' })
  @ApiNotFoundResponse({
    description: 'User not found in this organization.',
  })
  @ApiConflictResponse({
    description: 'Cannot demote the last active administrator.',
  })
  changeRole(
    @CurrentUser() user: AccessTokenPayload,
    @Param('userId', new ParseUUIDPipe({ version: '4' })) userId: string,
    @Body() payload: ChangeUserRoleDto,
  ): Promise<UserResponseDto> {
    return this.usersService.changeRole(user.org, userId, payload.role);
  }
}
