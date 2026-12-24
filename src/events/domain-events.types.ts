import type { TaskPriority, TaskStatus } from '../tasks/tasks.types.js';

/**
 * Typed, immutable domain-event payloads (Phase 6 Checkpoint 4).
 *
 * Every payload carries the tenant (`orgId`), correlation
 * (`requestId`, `undefined` outside an HTTP request), and the
 * occurrence time (`occurredAt`, ISO 8601 UTC). Events are facts
 * about something that already happened and committed — listeners
 * must treat them as read-only notifications, never as commands to
 * re-validate against the database. Fields are IDs and minimal facts
 * only; no titles, tokens, or other sensitive content travels in
 * events.
 */
interface DomainEventBase {
  readonly orgId: string;
  readonly requestId: string | undefined;
  readonly occurredAt: string;
}

export interface TaskCreatedEvent extends DomainEventBase {
  readonly taskId: string;
  readonly projectId: string;
  readonly createdById: string;
}

export interface TaskDeletedEvent extends DomainEventBase {
  readonly taskId: string;
  readonly projectId: string;
}

export interface TaskAssignedEvent extends DomainEventBase {
  readonly taskId: string;
  readonly assigneeId: string;
  readonly assignedById: string;
}

/** Before/after pair for one changed task field. */
export interface FieldChange<T> {
  readonly from: T;
  readonly to: T;
}

/**
 * The statistics-relevant fields `task.updated` can report. Only
 * fields whose values actually changed are present; title and
 * description changes are not captured here (they do not affect any
 * current listener).
 */
export interface TaskChanges {
  readonly status?: FieldChange<TaskStatus>;
  readonly priority?: FieldChange<TaskPriority | null>;
  readonly assigneeId?: FieldChange<string | null>;
  readonly dueDate?: FieldChange<string | null>;
}

export interface TaskUpdatedEvent extends DomainEventBase {
  readonly taskId: string;
  readonly projectId: string;
  readonly changes: TaskChanges;
}

export interface ProjectArchivedEvent extends DomainEventBase {
  readonly projectId: string;
}

export interface ProjectDeletedEvent extends DomainEventBase {
  readonly projectId: string;
}

/** Maps each event name to its payload shape. */
export interface DomainEventPayloads {
  'task.created': TaskCreatedEvent;
  'task.updated': TaskUpdatedEvent;
  'task.deleted': TaskDeletedEvent;
  'task.assigned': TaskAssignedEvent;
  'project.archived': ProjectArchivedEvent;
  'project.deleted': ProjectDeletedEvent;
}
