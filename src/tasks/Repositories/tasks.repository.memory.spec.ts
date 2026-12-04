import { describe, it, expect, beforeEach } from 'vitest';
import { InMemoryTasksRepository } from './tasks.repository.memory.js';

describe('InMemoryTasksRepository', () => {
  const orgA = '11111111-1111-4111-8111-111111111111';
  const orgB = '22222222-2222-4222-8222-222222222222';
  const projectA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const projectB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  let repo: InMemoryTasksRepository;
  beforeEach(() => {
    repo = new InMemoryTasksRepository();
  });

  it('creates a task with defaults and the supplied task number', async () => {
    const task = await repo.create(orgA, projectA, 4, {
      title: 'First task',
    });
    expect(task).toMatchObject({
      organizationId: orgA,
      projectId: projectA,
      number: 4,
      title: 'First task',
      status: 'TODO',
      priority: 'MEDIUM',
      description: null,
      assigneeId: null,
      dueDate: null,
    });
    expect(task.id).toBeTruthy();
    expect(task.createdAt).toBe(task.updatedAt);
  });

  it('stores optional values supplied during creation', async () => {
    const task = await repo.create(orgA, projectA, 1, {
      title: 'Task',
      description: 'Details',
      priority: 'URGENT',
      assigneeId: 'user-1',
      dueDate: '2026-12-01',
    });
    expect(task).toMatchObject({
      description: 'Details',
      priority: 'URGENT',
      assigneeId: 'user-1',
      dueDate: '2026-12-01',
    });
  });

  it('finds a task by ID for its organization', async () => {
    const task = await repo.create(orgA, projectA, 1, { title: 'Task' });
    expect(await repo.findById(orgA, task.id)).toEqual(task);
  });

  it('returns null for a missing task or another organization', async () => {
    const task = await repo.create(orgA, projectA, 1, { title: 'Task' });
    expect(await repo.findById(orgA, 'missing')).toBeNull();
    expect(await repo.findById(orgB, task.id)).toBeNull();
  });

  it('lists only tasks belonging to the specified project and organization', async () => {
    await repo.create(orgA, projectA, 1, { title: 'A1' });
    await repo.create(orgA, projectB, 1, { title: 'B1' });
    await repo.create(orgB, projectA, 2, { title: 'Other org' });
    const result = await repo.findByProject(orgA, projectA, {
      page: 1,
      limit: 20,
    });
    expect(result.items.map((task) => task.title)).toEqual(['A1']);
  });

  it('sorts project tasks by descending task number', async () => {
    await repo.create(orgA, projectA, 1, { title: 'One' });
    await repo.create(orgA, projectA, 3, { title: 'Three' });
    await repo.create(orgA, projectA, 2, { title: 'Two' });
    const result = await repo.findByProject(orgA, projectA, {
      page: 1,
      limit: 20,
    });
    expect(result.items.map((task) => task.number)).toEqual([3, 2, 1]);
  });

  it('sorts by multiple allowed fields and supports descending order', async () => {
    await repo.create(orgA, projectA, 1, {
      title: 'One',
      priority: 'HIGH',
    });
    await repo.create(orgA, projectA, 2, {
      title: 'Two',
      priority: 'HIGH',
    });
    await repo.create(orgA, projectA, 3, {
      title: 'Three',
      priority: 'LOW',
    });

    const result = await repo.findByProject(orgA, projectA, {
      page: 1,
      limit: 20,
      sort: [
        { field: 'priority', direction: 'asc' },
        { field: 'number', direction: 'desc' },
      ],
    });

    expect(result.items.map((task) => task.number)).toEqual([3, 2, 1]);
  });

  it('filters tasks by status, priority, and assignee', async () => {
    const first = await repo.create(orgA, projectA, 1, {
      title: 'First',
      priority: 'HIGH',
      assigneeId: 'user-1',
    });
    await repo.update(orgA, first.id, { status: 'IN_PROGRESS' });
    await repo.create(orgA, projectA, 2, {
      title: 'Second',
      priority: 'LOW',
      assigneeId: 'user-2',
    });

    const byStatus = await repo.findByProject(orgA, projectA, {
      status: ['IN_PROGRESS'],
      page: 1,
      limit: 20,
    });
    expect(byStatus.items).toHaveLength(1);

    const byPriority = await repo.findByProject(orgA, projectA, {
      priority: ['LOW'],
      page: 1,
      limit: 20,
    });
    expect(byPriority.items.map((task) => task.title)).toEqual(['Second']);

    const byAssignee = await repo.findByProject(orgA, projectA, {
      assigneeId: 'user-1',
      page: 1,
      limit: 20,
    });
    expect(byAssignee.items.map((task) => task.title)).toEqual(['First']);

    const combined = await repo.findByProject(orgA, projectA, {
      status: ['IN_PROGRESS'],
      priority: ['HIGH'],
      assigneeId: 'user-1',
      page: 1,
      limit: 20,
    });
    expect(combined.items).toHaveLength(1);
  });

  it('returns page slices and the total matching task count', async () => {
    for (let index = 1; index <= 57; index += 1) {
      await repo.create(orgA, projectA, index, { title: `Task ${index}` });
    }

    const page1 = await repo.findByProject(orgA, projectA, {
      page: 1,
      limit: 20,
    });
    const page2 = await repo.findByProject(orgA, projectA, {
      page: 2,
      limit: 20,
    });
    const page3 = await repo.findByProject(orgA, projectA, {
      page: 3,
      limit: 20,
    });
    const page4 = await repo.findByProject(orgA, projectA, {
      page: 4,
      limit: 20,
    });
    const noResults = await repo.findByProject(orgB, projectA, {
      page: 1,
      limit: 20,
    });

    expect(page1.items).toHaveLength(20);
    expect(page1.total).toBe(57);
    expect(page2.items).toHaveLength(20);
    expect(page2.total).toBe(57);
    expect(page3.items).toHaveLength(17);
    expect(page3.total).toBe(57);
    expect(page4).toEqual({ items: [], total: 57 });
    expect(noResults).toEqual({ items: [], total: 0 });
  });

  it('updates supplied fields and updatedAt', async () => {
    const task = await repo.create(orgA, projectA, 1, {
      title: 'Original',
    });
    await new Promise((resolve) => setTimeout(resolve, 2));
    const updated = await repo.update(orgA, task.id, {
      title: 'Changed',
      status: 'IN_PROGRESS',
    });
    expect(updated).toMatchObject({ title: 'Changed', status: 'IN_PROGRESS' });
    expect(updated?.updatedAt).not.toBe(task.updatedAt);
  });

  it('preserves fields not included in an update', async () => {
    const task = await repo.create(orgA, projectA, 1, {
      title: 'Original',
      description: 'Keep me',
    });
    const updated = await repo.update(orgA, task.id, { title: 'Changed' });
    expect(updated?.description).toBe('Keep me');
    expect(updated?.priority).toBe('MEDIUM');
  });

  it('ignores undefined values in an update', async () => {
    const task = await repo.create(orgA, projectA, 1, {
      title: 'Original',
      description: 'Keep me',
      priority: 'HIGH',
      assigneeId: 'user-1',
      dueDate: '2026-12-31',
    });
    const updated = await repo.update(orgA, task.id, {
      title: 'Changed',
      description: undefined,
      priority: undefined,
      assigneeId: undefined,
      dueDate: undefined,
    });
    expect(updated).toMatchObject({
      title: 'Changed',
      description: 'Keep me',
      priority: 'HIGH',
      assigneeId: 'user-1',
      dueDate: '2026-12-31',
    });
  });

  it('applies explicitly supplied null values', async () => {
    const task = await repo.create(orgA, projectA, 1, {
      title: 'Original',
      description: 'Keep me',
      assigneeId: 'user-1',
    });
    const updated = await repo.update(orgA, task.id, {
      description: null,
      assigneeId: null,
    });
    expect(updated).toMatchObject({ description: null, assigneeId: null });
  });

  it('returns null when updating a missing or foreign task', async () => {
    expect(await repo.update(orgA, 'missing', { title: 'Changed' })).toBeNull();
    const task = await repo.create(orgA, projectA, 1, { title: 'Task' });
    expect(await repo.update(orgB, task.id, { title: 'Changed' })).toBeNull();
  });

  it('deletes a task belonging to the organization', async () => {
    const task = await repo.create(orgA, projectA, 1, { title: 'Task' });
    expect(await repo.delete(orgA, task.id)).toBe(true);
    expect(await repo.findById(orgA, task.id)).toBeNull();
  });

  it('does not delete a task belonging to another organization', async () => {
    const task = await repo.create(orgA, projectA, 1, { title: 'Task' });
    expect(await repo.delete(orgB, task.id)).toBe(false);
    expect(await repo.findById(orgA, task.id)).not.toBeNull();
  });

  it('deletes all tasks for one project and organization only', async () => {
    const sameProject = await repo.create(orgA, projectA, 1, {
      title: 'Delete me',
    });
    const otherProject = await repo.create(orgA, projectB, 1, {
      title: 'Keep project',
    });
    const otherOrg = await repo.create(orgB, projectA, 1, {
      title: 'Keep org',
    });
    await repo.deleteByProject(orgA, projectA);
    expect(await repo.findById(orgA, sameProject.id)).toBeNull();
    expect(await repo.findById(orgA, otherProject.id)).not.toBeNull();
    expect(await repo.findById(orgB, otherOrg.id)).not.toBeNull();
  });
});
