import { UserRole } from '../users/user-role.enum.js';
import type { Task } from './tasks.types.js';

/** The verified identity the ownership policies reason about. */
export interface TaskActor {
  id: string;
  role: UserRole;
}

type OwnedTask = Pick<Task, 'createdById' | 'assigneeId'>;

/**
 * Pure ownership policy for task updates: ADMIN/MANAGER may update any
 * task in their organization; a MEMBER only a task they created or one
 * assigned to them. A null creator never counts as "created by me".
 */
export function canModifyTask(actor: TaskActor, task: OwnedTask): boolean {
  if (actor.role === UserRole.ADMIN || actor.role === UserRole.MANAGER) {
    return true;
  }
  return (
    (task.createdById !== null && task.createdById === actor.id) ||
    task.assigneeId === actor.id
  );
}

/**
 * Pure ownership policy for task deletion: ADMIN/MANAGER may delete any
 * task in their organization; a MEMBER only tasks they created. Being
 * the assignee alone does not grant deletion, and a null creator can
 * never be deleted by a MEMBER.
 */
export function canDeleteTask(actor: TaskActor, task: OwnedTask): boolean {
  if (actor.role === UserRole.ADMIN || actor.role === UserRole.MANAGER) {
    return true;
  }
  return task.createdById !== null && task.createdById === actor.id;
}
