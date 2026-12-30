import { NotificationLogEntity } from './notification-log.entity.js';
import { OrganizationEntity } from './organization.entity.js';
import { ProjectEntity } from './project.entity.js';
import { RefreshTokenEntity } from './refresh-token.entity.js';
import { TaskEntity } from './task.entity.js';
import { UserEntity } from './user.entity.js';

export const databaseEntities = [
  OrganizationEntity,
  UserEntity,
  ProjectEntity,
  TaskEntity,
  RefreshTokenEntity,
  NotificationLogEntity,
];

export {
  NotificationLogEntity,
  OrganizationEntity,
  ProjectEntity,
  RefreshTokenEntity,
  TaskEntity,
  UserEntity,
};
