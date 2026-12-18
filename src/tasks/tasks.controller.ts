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
import { BulkCreateTasksDto } from './dto/bulk-create-tasks.dto.js';
import { CreateTaskDto } from './dto/create-task.dto.js';
import { TaskFeedQueryDto } from './dto/task-feed-query.dto.js';
import { TaskFiltersDto } from './dto/task-filters.dto.js';
import { TaskResponseDto } from './dto/task-response.dto.js';
import { UpdateTaskDto } from './dto/update-task.dto.js';
import { TasksService } from './tasks.service.js';
import {
  TASK_DEFAULT_SORT,
  TASK_DEFAULT_SORT_QUERY,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_SORT_FIELDS,
  type TaskPriority,
  type TaskStatus,
  type TaskSort,
} from './tasks.types.js';

@ApiTags('Tasks')
@SkipThrottle()
@Controller()
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get('tasks')
  @ApiOperation({
    summary: 'Get the organization task feed',
    description:
      'Cursor-paginated feed ordered by creation time, newest first. Use nextCursor from the response as cursor for the next page.',
  })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20 })
  @ApiQuery({
    name: 'cursor',
    required: false,
    type: String,
    description: 'Opaque nextCursor returned by the previous response.',
  })
  @ApiQuery({ name: 'projectId', required: false, format: 'uuid' })
  @ApiQuery({
    name: 'status',
    required: false,
    isArray: true,
    explode: false,
    enum: ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'],
    description: 'Comma-separated statuses.',
  })
  @ApiQuery({ name: 'assigneeId', required: false, format: 'uuid' })
  @ApiOkResponse({
    description: 'Task feed and cursor metadata (limit, hasMore, nextCursor).',
  })
  @ApiBadRequestResponse({ description: 'Invalid query parameter or cursor.' })
  getTaskFeed(
    @CurrentUser() user: AccessTokenPayload,
    @Query(PaginationOptionsPipe) query: TaskFeedQueryDto,
    @Query('status', new ParseCsvEnumPipe(TASK_STATUSES))
    status?: TaskStatus[],
  ) {
    return this.tasksService.getTaskFeed(user.org, {
      projectId: query.projectId,
      status,
      assigneeId: query.assigneeId,
      limit: query.limit,
      cursor: query.cursor,
    });
  }

  @Post('projects/:projectId/tasks')
  @ApiOperation({ summary: 'Create a task in a project' })
  @ApiParam({ name: 'projectId', format: 'uuid' })
  @ApiCreatedResponse({
    type: TaskResponseDto,
    description: 'Created task. The Location response header contains its URL.',
  })
  @ApiBadRequestResponse({ description: 'Invalid project ID or request body.' })
  @ApiNotFoundResponse({
    description: 'Project not found in this organization.',
  })
  @ApiConflictResponse({
    description: 'Cannot create tasks in an archived project.',
  })
  @ApiUnprocessableEntityResponse({
    description: 'Task field validation failed.',
  })
  async createTask(
    @CurrentUser() user: AccessTokenPayload,
    @Param('projectId', new ParseUUIDPipe({ version: '4' })) projectId: string,
    @Body() payload: CreateTaskDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<TaskResponseDto> {
    const task = await this.tasksService.createTask(
      user.org,
      projectId,
      payload,
      user.sub,
    );
    response.setHeader('Location', `/api/v1/tasks/${task.id}`);
    return task;
  }

  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @Post('projects/:projectId/tasks/bulk')
  @ApiOperation({
    summary: 'Bulk-create tasks',
    description:
      'Creates 1–50 tasks atomically. If any item fails, the entire operation is rolled back.',
  })
  @ApiParam({ name: 'projectId', format: 'uuid' })
  @ApiCreatedResponse({ type: TaskResponseDto, isArray: true })
  @ApiBadRequestResponse({
    description: 'Invalid project ID or request shape.',
  })
  @ApiNotFoundResponse({
    description: 'Project not found in this organization.',
  })
  @ApiConflictResponse({
    description: 'Cannot create tasks in an archived project.',
  })
  @ApiUnprocessableEntityResponse({
    description: 'One or more task items failed validation.',
  })
  bulkCreateTasks(
    @CurrentUser() user: AccessTokenPayload,
    @Param('projectId', new ParseUUIDPipe({ version: '4' })) projectId: string,
    @Body() payload: BulkCreateTasksDto,
  ): Promise<TaskResponseDto[]> {
    return this.tasksService.bulkCreateTasks(
      user.org,
      projectId,
      payload.tasks,
      user.sub,
    );
  }

  @Get('projects/:projectId/tasks')
  @ApiOperation({
    summary: 'List tasks in a project',
    description:
      'Returns paginated tasks with status, priority, assignee, unassigned, and sorting filters.',
  })
  @ApiParam({ name: 'projectId', format: 'uuid' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20 })
  @ApiQuery({
    name: 'status',
    required: false,
    isArray: true,
    explode: false,
    enum: ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'],
    description: 'Comma-separated statuses.',
  })
  @ApiQuery({
    name: 'priority',
    required: false,
    isArray: true,
    explode: false,
    enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'],
    description: 'Comma-separated priorities.',
  })
  @ApiQuery({ name: 'assigneeId', required: false, format: 'uuid' })
  @ApiQuery({
    name: 'unassigned',
    required: false,
    type: Boolean,
    description:
      'Set true to return unassigned tasks. Cannot be combined with assigneeId.',
  })
  @ApiQuery({
    name: 'sort',
    required: false,
    example: '-number',
    description:
      'Fields: number, priority, dueDate, createdAt. Prefix with - for descending.',
  })
  @ApiOkResponse({ description: 'Paginated task results.' })
  @ApiBadRequestResponse({
    description: 'Invalid query, pagination, or sorting.',
  })
  @ApiNotFoundResponse({
    description: 'Project not found in this organization.',
  })
  getProjectTasks(
    @CurrentUser() user: AccessTokenPayload,
    @Param('projectId', new ParseUUIDPipe({ version: '4' })) projectId: string,
    @Query(PaginationOptionsPipe) filters: TaskFiltersDto,
    @Query('status', new ParseCsvEnumPipe(TASK_STATUSES))
    status?: TaskStatus[],
    @Query('priority', new ParseCsvEnumPipe(TASK_PRIORITIES))
    priority?: TaskPriority[],
    @Query('sort', new ParseSortPipe(TASK_SORT_FIELDS, TASK_DEFAULT_SORT_QUERY))
    sort: readonly TaskSort[] = TASK_DEFAULT_SORT,
  ): Promise<PaginatedResponseDto<TaskResponseDto>> {
    return this.tasksService.getProjectTasks(user.org, projectId, {
      ...filters,
      status,
      priority,
      sort,
    });
  }

  @Get('tasks/:taskId')
  @ApiOperation({ summary: 'Get a task by ID' })
  @ApiParam({ name: 'taskId', format: 'uuid' })
  @ApiOkResponse({ type: TaskResponseDto })
  @ApiBadRequestResponse({ description: 'The task ID is not a UUIDv4.' })
  @ApiNotFoundResponse({ description: 'Task not found in this organization.' })
  getTask(
    @CurrentUser() user: AccessTokenPayload,
    @Param('taskId', new ParseUUIDPipe({ version: '4' })) taskId: string,
  ): Promise<TaskResponseDto> {
    return this.tasksService.getTask(user.org, taskId);
  }

  @Patch('tasks/:taskId')
  @ApiOperation({ summary: 'Update a task' })
  @ApiParam({ name: 'taskId', format: 'uuid' })
  @ApiOkResponse({ type: TaskResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid task ID or request body.' })
  @ApiNotFoundResponse({ description: 'Task not found in this organization.' })
  @ApiConflictResponse({
    description: 'Cannot modify tasks in an archived project.',
  })
  @ApiUnprocessableEntityResponse({
    description: 'Invalid field values or disallowed task status transition.',
  })
  updateTask(
    @CurrentUser() user: AccessTokenPayload,
    @Param('taskId', new ParseUUIDPipe({ version: '4' })) taskId: string,
    @Body() payload: UpdateTaskDto,
  ): Promise<TaskResponseDto> {
    return this.tasksService.updateTask(user.org, taskId, payload, {
      id: user.sub,
      role: user.role,
    });
  }

  @Delete('tasks/:taskId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a task' })
  @ApiParam({ name: 'taskId', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Task deleted.' })
  @ApiBadRequestResponse({ description: 'The task ID is not a UUIDv4.' })
  @ApiNotFoundResponse({ description: 'Task not found in this organization.' })
  @ApiConflictResponse({
    description: 'Cannot delete tasks in an archived project.',
  })
  deleteTask(
    @CurrentUser() user: AccessTokenPayload,
    @Param('taskId', new ParseUUIDPipe({ version: '4' })) taskId: string,
  ): Promise<void> {
    return this.tasksService.deleteTask(user.org, taskId, {
      id: user.sub,
      role: user.role,
    });
  }
}
