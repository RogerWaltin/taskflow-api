import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import type { AccessTokenPayload } from '../auth/access-token.service.js';
import { UserRole } from '../users/user-role.enum.js';
import type { PaginatedResponseDto } from '../common/pagination.js';
import { PaginationOptionsPipe } from '../common/pipes/pagination-options.pipe.js';
import { ParseCsvEnumPipe } from '../common/pipes/parse-csv-enum.pipe.js';
import { ParseSortPipe } from '../common/pipes/parse-sort.pipe.js';
import { CreateProjectDto } from './dto/create-project.dto.js';
import { ProjectFiltersDto } from './dto/project-filters.dto.js';
import { ProjectResponseDto } from './dto/project-response.dto.js';
import { ProjectStatisticsResponseDto } from './dto/project-statistics-response.dto.js';
import { UpdateProjectDto } from './dto/update-project.dto.js';
import { ProjectsService } from './projects.service.js';
import {
  PROJECT_DEFAULT_SORT,
  PROJECT_DEFAULT_SORT_QUERY,
  PROJECT_STATUSES,
  PROJECT_SORT_FIELDS,
  type ProjectSort,
  type ProjectStatus,
} from './projects.types.js';

@ApiTags('Projects')
@SkipThrottle()
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get()
  @ApiOperation({
    summary: 'List projects',
    description:
      "Returns the organization's projects with pagination, status filtering, and sorting.",
  })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    example: 20,
    description: 'Defaults to DEFAULT_PAGE_SIZE; capped by MAX_PAGE_SIZE.',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    isArray: true,
    explode: false,
    enum: ['ACTIVE', 'ARCHIVED'],
    description: 'Comma-separated project statuses.',
  })
  @ApiQuery({
    name: 'sort',
    required: false,
    example: '-createdAt',
    description:
      'Comma-separated sort terms. Fields: name, key, createdAt. Prefix with - for descending.',
  })
  @ApiOkResponse({ description: 'Paginated project results.' })
  @ApiBadRequestResponse({
    description: 'Invalid pagination, status, or sort query.',
  })
  fetchProjects(
    @CurrentUser() user: AccessTokenPayload,
    @Query(PaginationOptionsPipe) filters: ProjectFiltersDto,
    @Query('status', new ParseCsvEnumPipe(PROJECT_STATUSES))
    status?: ProjectStatus[],
    @Query(
      'sort',
      new ParseSortPipe(PROJECT_SORT_FIELDS, PROJECT_DEFAULT_SORT_QUERY),
    )
    sort: readonly ProjectSort[] = PROJECT_DEFAULT_SORT,
  ): Promise<PaginatedResponseDto<ProjectResponseDto>> {
    return this.projectsService.fetchProjects(user.org, {
      ...filters,
      status,
      sort,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a project by ID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ProjectResponseDto })
  @ApiBadRequestResponse({ description: 'The project ID is not a UUIDv4.' })
  @ApiNotFoundResponse({
    description: 'Project not found in this organization.',
  })
  fetchProject(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<ProjectResponseDto> {
    return this.projectsService.fetchOne(user.org, id);
  }

  @Get(':id/stats')
  @ApiOperation({
    summary: 'Get project task statistics',
    description:
      "Aggregate task counts per status for one project in the caller's organization, served through the cache (`X-Cache` reports HIT, MISS, or BYPASS).",
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ProjectStatisticsResponseDto })
  @ApiBadRequestResponse({ description: 'The project ID is not a UUIDv4.' })
  @ApiNotFoundResponse({
    description: 'Project not found in this organization.',
  })
  async fetchProjectStatistics(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ProjectStatisticsResponseDto> {
    const { statistics, cacheStatus } =
      await this.projectsService.fetchProjectStatistics(user.org, id);
    response.setHeader('X-Cache', cacheStatus);
    return statistics;
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Post()
  @ApiOperation({ summary: 'Create a project' })
  @ApiCreatedResponse({ type: ProjectResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid request body.' })
  @ApiUnprocessableEntityResponse({
    description: 'Project field validation failed.',
  })
  createProject(
    @CurrentUser() user: AccessTokenPayload,
    @Body() payload: CreateProjectDto,
  ): Promise<ProjectResponseDto> {
    return this.projectsService.createProject(user.org, payload);
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Patch(':id')
  @ApiOperation({ summary: 'Update a project' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ProjectResponseDto })
  @ApiBadRequestResponse({
    description: 'Invalid project ID or request body.',
  })
  @ApiNotFoundResponse({
    description: 'Project not found in this organization.',
  })
  @ApiUnprocessableEntityResponse({
    description: 'Project field validation failed.',
  })
  updateProject(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() payload: UpdateProjectDto,
  ): Promise<ProjectResponseDto> {
    return this.projectsService.updateProject(user.org, id, payload);
  }

  @Roles(UserRole.ADMIN)
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a project' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Project deleted.' })
  @ApiBadRequestResponse({ description: 'The project ID is not a UUIDv4.' })
  @ApiNotFoundResponse({
    description: 'Project not found in this organization.',
  })
  @ApiConflictResponse({
    description: 'Project cannot be deleted while it contains tasks.',
  })
  deleteProject(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.projectsService.deleteProject(user.org, id);
  }
}
