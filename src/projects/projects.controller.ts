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
} from '@nestjs/common';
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

import { OrgId } from '../common/decorators/org-id.decorator.js';
import type { PaginatedResponseDto } from '../common/pagination.js';
import { PaginationOptionsPipe } from '../common/pipes/pagination-options.pipe.js';
import { ParseCsvEnumPipe } from '../common/pipes/parse-csv-enum.pipe.js';
import { ParseSortPipe } from '../common/pipes/parse-sort.pipe.js';
import { CreateProjectDto } from './dto/create-project.dto.js';
import { ProjectFiltersDto } from './dto/project-filters.dto.js';
import { ProjectResponseDto } from './dto/project-response.dto.js';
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
    @OrgId() orgId: string,
    @Query(PaginationOptionsPipe) filters: ProjectFiltersDto,
    @Query('status', new ParseCsvEnumPipe(PROJECT_STATUSES))
    status?: ProjectStatus[],
    @Query(
      'sort',
      new ParseSortPipe(PROJECT_SORT_FIELDS, PROJECT_DEFAULT_SORT_QUERY),
    )
    sort: readonly ProjectSort[] = PROJECT_DEFAULT_SORT,
  ): Promise<PaginatedResponseDto<ProjectResponseDto>> {
    return this.projectsService.fetchProjects(orgId, {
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
    @OrgId() orgId: string,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<ProjectResponseDto> {
    return this.projectsService.fetchOne(orgId, id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a project' })
  @ApiCreatedResponse({ type: ProjectResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid request body.' })
  @ApiUnprocessableEntityResponse({
    description: 'Project field validation failed.',
  })
  createProject(
    @OrgId() orgId: string,
    @Body() payload: CreateProjectDto,
  ): Promise<ProjectResponseDto> {
    return this.projectsService.createProject(orgId, payload);
  }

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
    @OrgId() orgId: string,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() payload: UpdateProjectDto,
  ): Promise<ProjectResponseDto> {
    return this.projectsService.updateProject(orgId, id, payload);
  }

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
    @OrgId() orgId: string,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.projectsService.deleteProject(orgId, id);
  }
}
