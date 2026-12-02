import { OrganizationEntity } from './organization.entity.js';
import { ProjectEntity } from './project.entity.js';
import { TaskEntity } from './task.entity.js';
import { UserEntity } from './user.entity.js';

export const databaseEntities = [
  OrganizationEntity,
  UserEntity,
  ProjectEntity,
  TaskEntity,
];

export { OrganizationEntity, ProjectEntity, TaskEntity, UserEntity };
