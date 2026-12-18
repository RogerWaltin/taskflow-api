import type { UserRole } from './user-role.enum.js';

export interface UserRecord {
  id: string;
  organizationId: string;
  email: string;
  name: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NewUser {
  email: string;
  name: string;
  role: UserRole;
  passwordHash: string;
}

export interface UserListQuery {
  page: number;
  limit: number;
}
