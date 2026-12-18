import type { PaginatedResult } from '../../common/pagination.js';
import type { UserRole } from '../user-role.enum.js';
import type { NewUser, UserListQuery, UserRecord } from '../users.types.js';

export abstract class UsersRepository {
  abstract create(orgId: string, data: NewUser): Promise<UserRecord>;

  abstract findById(orgId: string, id: string): Promise<UserRecord | null>;

  /** Emails are globally unique (users_email_uq), so this lookup is unscoped. */
  abstract findByEmail(email: string): Promise<UserRecord | null>;

  abstract list(
    orgId: string,
    query: UserListQuery,
  ): Promise<PaginatedResult<UserRecord>>;

  abstract updateRole(
    orgId: string,
    id: string,
    role: UserRole,
  ): Promise<UserRecord | null>;

  /**
   * Locks the organization row until the surrounding transaction ends and
   * returns false when the organization does not exist. Callers must run
   * this inside a transaction; it is the serialization point for the
   * last-admin rule.
   */
  abstract lockOrganization(orgId: string): Promise<boolean>;

  abstract countActiveAdmins(orgId: string): Promise<number>;
}
