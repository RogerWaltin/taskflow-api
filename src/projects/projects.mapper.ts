import type { ProjectResponseDto } from './dto/project-response.dto.js';
import type { ProjectStatisticsResponseDto } from './dto/project-statistics-response.dto.js';
import type { Project } from './projects.types.js';
import type { ProjectStatistics } from '../tasks/tasks.types.js';

export function toProjectResponse(project: Project): ProjectResponseDto {
  return {
    id: project.id,
    key: project.key,
    name: project.name,
    description: project.description,
    status: project.status,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

export function toProjectStatisticsResponse(
  statistics: ProjectStatistics,
): ProjectStatisticsResponseDto {
  return {
    totalTasks: statistics.totalTasks,
    todo: statistics.todo,
    inProgress: statistics.inProgress,
    inReview: statistics.inReview,
    done: statistics.done,
  };
}
