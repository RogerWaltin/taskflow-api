/**
 * Centralised domain-event names. Services emit through these
 * constants and listeners subscribe through them, so a rename cannot
 * silently desynchronise publisher and subscriber.
 */
export const DomainEvents = {
  TASK_CREATED: 'task.created',
  TASK_UPDATED: 'task.updated',
  TASK_DELETED: 'task.deleted',
  TASK_ASSIGNED: 'task.assigned',
  PROJECT_ARCHIVED: 'project.archived',
  PROJECT_DELETED: 'project.deleted',
} as const;

export type DomainEventName = (typeof DomainEvents)[keyof typeof DomainEvents];
