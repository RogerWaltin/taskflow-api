import { describe, expect, it } from 'vitest';

import { UserRole } from '../users/user-role.enum.js';
import {
  canDeleteTask,
  canModifyTask,
  type TaskActor,
} from './tasks.policy.js';

const admin: TaskActor = { id: 'admin-1', role: UserRole.ADMIN };
const manager: TaskActor = { id: 'manager-1', role: UserRole.MANAGER };
const creator: TaskActor = { id: 'member-creator', role: UserRole.MEMBER };
const assignee: TaskActor = { id: 'member-assignee', role: UserRole.MEMBER };
const outsider: TaskActor = { id: 'member-other', role: UserRole.MEMBER };

const task = { createdById: creator.id, assigneeId: assignee.id };
const legacyTask = { createdById: null, assigneeId: assignee.id };
const nullCreatorUnassigned = { createdById: null, assigneeId: null };

describe('canModifyTask', () => {
  it.each([
    ['ADMIN can update any task', admin, task, true],
    ['MANAGER can update any task', manager, task, true],
    ['MEMBER can update a task they created', creator, task, true],
    ['MEMBER can update a task assigned to them', assignee, task, true],
    ['MEMBER cannot update an unrelated task', outsider, task, false],
    [
      'MEMBER cannot update a null-creator task unless assigned',
      creator,
      legacyTask,
      false,
    ],
    [
      'MEMBER assignee can update a null-creator task',
      assignee,
      legacyTask,
      true,
    ],
    [
      'MEMBER cannot update an unassigned null-creator task',
      outsider,
      nullCreatorUnassigned,
      false,
    ],
    ['ADMIN can update a null-creator task', admin, legacyTask, true],
  ] as const)('%s', (_name, actor, ownedTask, expected) => {
    expect(canModifyTask(actor, ownedTask)).toBe(expected);
  });
});

describe('canDeleteTask', () => {
  it.each([
    ['ADMIN can delete any task', admin, task, true],
    ['MANAGER can delete any task', manager, task, true],
    ['MEMBER can delete a task they created', creator, task, true],
    ['MEMBER cannot delete merely because assigned', assignee, task, false],
    ['MEMBER cannot delete an unrelated task', outsider, task, false],
    ['MEMBER cannot delete a null-creator task', creator, legacyTask, false],
    ['ADMIN can delete a null-creator task', admin, legacyTask, true],
    ['MANAGER can delete a null-creator task', manager, legacyTask, true],
  ] as const)('%s', (_name, actor, ownedTask, expected) => {
    expect(canDeleteTask(actor, ownedTask)).toBe(expected);
  });
});
