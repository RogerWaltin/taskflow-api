import { SetMetadata } from '@nestjs/common';

import { UserRole } from '../users/user-role.enum.js';

export const ROLES_KEY = 'roles';

/**
 * Restricts a handler (or controller) to the given roles. Authorization
 * logic itself lives in RolesGuard, not in this decorator.
 */
export const Roles = (...roles: UserRole[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);
