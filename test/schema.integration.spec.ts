import { randomUUID } from 'node:crypto';
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  databaseEntities,
  OrganizationEntity,
  ProjectEntity,
  TaskEntity,
  UserEntity,
} from '../src/database/entities/index.js';
import { InitialSchema1764585600000 } from '../src/database/migrations/1764585600000-InitialSchema.js';
import { PhaseThreeIntegrityConstraints1765238400000 } from '../src/database/migrations/1765238400000-PhaseThreeIntegrityConstraints.js';
import { TaskFeedIndexes1765238401000 } from '../src/database/migrations/1765238401000-TaskFeedIndexes.js';
import { PhaseFourAuthFoundation1797244200000 } from '../src/database/migrations/1797244200000-PhaseFourAuthFoundation.js';
import { RefreshTokenSessions1797330600000 } from '../src/database/migrations/1797330600000-RefreshTokenSessions.js';
import { TaskCreatorAttribution1797417000000 } from '../src/database/migrations/1797417000000-TaskCreatorAttribution.js';
import { NotificationLogs1797500000000 } from '../src/database/migrations/1797500000000-NotificationLogs.js';
import { seedDatabase } from '../src/database/seed.js';
import { assertSafeTestDatabaseUrl } from './support/safe-test-database.js';

const databaseTestUrl = process.env.DATABASE_TEST_URL;
const safeTestDatabase = databaseTestUrl
  ? assertSafeTestDatabaseUrl(databaseTestUrl)
  : undefined;

const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface TaskInsertOptions {
  organizationId: string;
  projectId: string;
  id?: string;
  number?: number;
  status?: string;
  priority?: string | null;
  assigneeId?: string | null;
  createdById?: string | null;
  dueDate?: string | null;
}

interface ConstraintRow {
  conname: string;
  contype: string;
  definition: string;
}

const CREATED_AT = '2026-02-01T00:00:00.000Z';

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

async function insertOrganization(
  dataSource: DataSource,
  id = randomUUID(),
  name = `Organization ${id}`,
): Promise<string> {
  await dataSource.query(
    `INSERT INTO organizations (id, name, created_at, updated_at)
     VALUES ($1, $2, $3, $4)`,
    [id, name, CREATED_AT, CREATED_AT],
  );

  return id;
}

async function insertUser(
  dataSource: DataSource,
  organizationId: string,
  id = randomUUID(),
): Promise<string> {
  await dataSource.query(
    `INSERT INTO users (id, organization_id, email, name, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      id,
      organizationId,
      `user-${id}@example.com`,
      `User ${id}`,
      CREATED_AT,
      CREATED_AT,
    ],
  );

  return id;
}

async function insertProject(
  dataSource: DataSource,
  organizationId: string,
  key = 'AB',
  status = 'ACTIVE',
  id = randomUUID(),
): Promise<string> {
  await dataSource.query(
    `INSERT INTO projects (
       id, organization_id, "key", name, description, status,
       next_task_number, created_at, updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      id,
      organizationId,
      key,
      `Project ${key}`,
      null,
      status,
      1,
      CREATED_AT,
      CREATED_AT,
    ],
  );

  return id;
}

async function insertTask(
  dataSource: DataSource,
  options: TaskInsertOptions,
): Promise<string> {
  const id = options.id ?? randomUUID();

  await dataSource.query(
    `INSERT INTO tasks (
       id, organization_id, project_id, number, title, description,
       status, priority, assignee_id, created_by_id, due_date, created_at, updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
    [
      id,
      options.organizationId,
      options.projectId,
      options.number ?? 1,
      `Task ${id}`,
      null,
      options.status ?? 'TODO',
      options.priority === undefined ? 'MEDIUM' : options.priority,
      options.assigneeId ?? null,
      options.createdById ?? null,
      options.dueDate ?? null,
      CREATED_AT,
      CREATED_AT,
    ],
  );

  return id;
}

async function rowCounts(
  dataSource: DataSource,
): Promise<Record<string, string>> {
  const rows = await dataSource.query<
    { table_name: string; row_count: string }[]
  >(`
    SELECT 'organizations' AS table_name, COUNT(*)::text AS row_count FROM organizations
    UNION ALL
    SELECT 'users' AS table_name, COUNT(*)::text AS row_count FROM users
    UNION ALL
    SELECT 'projects' AS table_name, COUNT(*)::text AS row_count FROM projects
    UNION ALL
    SELECT 'tasks' AS table_name, COUNT(*)::text AS row_count FROM tasks
  `);

  return Object.fromEntries(rows.map((row) => [row.table_name, row.row_count]));
}

async function getConstraints(
  dataSource: DataSource,
): Promise<Map<string, ConstraintRow>> {
  const rows = await dataSource.query<ConstraintRow[]>(`
    SELECT conname, contype, pg_get_constraintdef(oid) AS definition
    FROM pg_constraint
    WHERE connamespace = current_schema()::regnamespace
  `);

  return new Map(rows.map((row) => [row.conname, row]));
}

interface IndexColumn {
  column: string;
  descending: boolean;
  nullsFirst: boolean;
}

async function getIndexColumns(
  dataSource: DataSource,
  indexName: string,
): Promise<IndexColumn[]> {
  const rows = await dataSource.query<
    { column_definition: string; option: number }[]
  >(
    `SELECT
       pg_get_indexdef(i.indexrelid, k.ord::integer, true) AS column_definition,
       o.option
     FROM pg_index i
     JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord) ON true
     JOIN LATERAL unnest(i.indoption) WITH ORDINALITY AS o(option, ord2)
       ON o.ord2 = k.ord
     WHERE i.indexrelid = $1::regclass
     ORDER BY k.ord`,
    [indexName],
  );

  // PostgreSQL stores index direction and null ordering as option bits:
  // 1 = DESC, 2 = NULLS FIRST.
  return rows.map((row) => ({
    column: normalizeWhitespace(row.column_definition),
    descending: (row.option & 1) !== 0,
    nullsFirst: (row.option & 2) !== 0,
  }));
}

async function getIndexPredicate(
  dataSource: DataSource,
  indexName: string,
): Promise<string | null> {
  const rows = await dataSource.query<{ predicate: string | null }[]>(
    `SELECT pg_get_expr(i.indpred, i.indrelid) AS predicate
     FROM pg_index i
     WHERE i.indexrelid = $1::regclass`,
    [indexName],
  );

  return rows[0]?.predicate ?? null;
}

// This suite applies real migrations and truncates tables. It is skipped
// unless DATABASE_TEST_URL points at a dedicated test database. The safety
// guard refuses names without a standalone "test" segment and refuses the
// application database, so a typo cannot wipe development data.
//
//   docker compose up -d
//   $env:DATABASE_TEST_URL='postgresql://taskflow:taskflow@localhost:5433/taskflow_test'
//   npm test -- test/schema.integration.spec.ts
describe.skipIf(!safeTestDatabase)('relational schema (integration)', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = new DataSource({
      type: 'postgres',
      url: safeTestDatabase?.url as string,
      entities: databaseEntities,
      migrations: [
        InitialSchema1764585600000,
        PhaseThreeIntegrityConstraints1765238400000,
        TaskFeedIndexes1765238401000,
        PhaseFourAuthFoundation1797244200000,
        RefreshTokenSessions1797330600000,
        TaskCreatorAttribution1797417000000,
        NotificationLogs1797500000000,
      ],
      synchronize: false,
      installExtensions: false,
      uuidExtension: 'pgcrypto',
    });

    await dataSource.initialize();
    await dataSource.runMigrations();
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      await dataSource.destroy();
    }
  });

  beforeEach(async () => {
    await dataSource.query(
      'TRUNCATE TABLE notification_logs, refresh_tokens, tasks, projects, users, organizations CASCADE',
    );
  });

  it('creates the tenant and refresh-session tables with their columns', async () => {
    const rows = await dataSource.query<
      { table_name: string; column_name: string }[]
    >(`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name IN ('organizations', 'users', 'projects', 'tasks', 'refresh_tokens')
      ORDER BY table_name, ordinal_position
    `);

    const columnsByTable = new Map<string, string[]>();
    for (const row of rows) {
      const columns = columnsByTable.get(row.table_name) ?? [];
      columns.push(row.column_name);
      columnsByTable.set(row.table_name, columns);
    }

    expect([...columnsByTable.keys()].sort()).toEqual([
      'organizations',
      'projects',
      'refresh_tokens',
      'tasks',
      'users',
    ]);
    expect(columnsByTable.get('organizations')).toEqual(
      expect.arrayContaining([
        'id',
        'name',
        'slug',
        'created_at',
        'updated_at',
      ]),
    );
    expect(columnsByTable.get('users')).toEqual(
      expect.arrayContaining([
        'id',
        'organization_id',
        'email',
        'name',
        'password_hash',
        'role',
        'is_active',
        'created_at',
        'updated_at',
      ]),
    );
    expect(columnsByTable.get('projects')).toEqual(
      expect.arrayContaining([
        'id',
        'organization_id',
        'key',
        'name',
        'description',
        'status',
        'next_task_number',
        'created_at',
        'updated_at',
      ]),
    );
    expect(columnsByTable.get('refresh_tokens')).toEqual(
      expect.arrayContaining([
        'id',
        'user_id',
        'family_id',
        'token_hash',
        'expires_at',
        'used_at',
        'revoked_at',
        'created_at',
      ]),
    );
    expect(columnsByTable.get('tasks')).toEqual(
      expect.arrayContaining([
        'id',
        'organization_id',
        'project_id',
        'number',
        'title',
        'description',
        'status',
        'priority',
        'priority_rank',
        'assignee_id',
        'due_date',
        'created_at',
        'updated_at',
      ]),
    );
  });

  it('gives every ID a database-side UUID default and derives priority_rank', async () => {
    const idDefaults = await dataSource.query<
      { table_name: string; column_default: string | null }[]
    >(`
      SELECT table_name, column_default
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND column_name = 'id'
        AND table_name IN ('organizations', 'users', 'projects', 'tasks')
      ORDER BY table_name
    `);

    expect(idDefaults).toEqual([
      { table_name: 'organizations', column_default: 'gen_random_uuid()' },
      { table_name: 'projects', column_default: 'gen_random_uuid()' },
      { table_name: 'tasks', column_default: 'gen_random_uuid()' },
      { table_name: 'users', column_default: 'gen_random_uuid()' },
    ]);

    const priorityRank = await dataSource.query<
      { is_generated: string; generation_expression: string }[]
    >(`
      SELECT is_generated, generation_expression
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'tasks'
        AND column_name = 'priority_rank'
    `);

    expect(priorityRank).toHaveLength(1);
    expect(priorityRank[0].is_generated).toBe('ALWAYS');

    const generationExpression = normalizeWhitespace(
      priorityRank[0].generation_expression,
    );
    for (const fragment of [
      'CASE priority',
      "WHEN 'LOW'",
      "WHEN 'MEDIUM'",
      "WHEN 'HIGH'",
      "WHEN 'URGENT'",
      'ELSE 0',
      '::smallint',
    ]) {
      expect(generationExpression).toContain(fragment);
    }

    const [organization] = await dataSource.query<{ id: string }[]>(
      `INSERT INTO organizations (name) VALUES ($1) RETURNING id`,
      ['Generated Organization'],
    );
    expect(organization.id).toMatch(UUID_V4_PATTERN);

    const [user] = await dataSource.query<{ id: string }[]>(
      `INSERT INTO users (organization_id, email, name)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [organization.id, 'generated@example.com', 'Generated User'],
    );
    expect(user.id).toMatch(UUID_V4_PATTERN);

    const [project] = await dataSource.query<
      { id: string; status: string; next_task_number: number }[]
    >(
      `INSERT INTO projects (organization_id, "key", name)
       VALUES ($1, $2, $3)
       RETURNING id, status, next_task_number`,
      [organization.id, 'AB', 'Generated Project'],
    );
    expect(project.id).toMatch(UUID_V4_PATTERN);
    expect(project).toMatchObject({ status: 'ACTIVE', next_task_number: 1 });

    const [task] = await dataSource.query<
      {
        id: string;
        status: string;
        priority: string | null;
        priority_rank: number;
      }[]
    >(
      `INSERT INTO tasks (organization_id, project_id, number, title)
       VALUES ($1, $2, $3, $4)
       RETURNING id, status, priority, priority_rank`,
      [organization.id, project.id, 1, 'Generated Task'],
    );
    expect(task.id).toMatch(UUID_V4_PATTERN);
    expect(task).toMatchObject({
      status: 'TODO',
      priority: null,
      priority_rank: 0,
    });
  });

  it('lets TypeORM insert entities without client-generated UUIDs', async () => {
    const organization = await dataSource
      .getRepository(OrganizationEntity)
      .save({ name: 'Typed Organization' });
    expect(organization.id).toMatch(UUID_V4_PATTERN);

    const user = await dataSource.getRepository(UserEntity).save({
      organizationId: organization.id,
      email: 'typed@example.com',
      name: 'Typed User',
    });
    expect(user.id).toMatch(UUID_V4_PATTERN);

    const project = await dataSource.getRepository(ProjectEntity).save({
      organizationId: organization.id,
      key: 'AB',
      name: 'Typed Project',
    });
    expect(project.id).toMatch(UUID_V4_PATTERN);
    expect(project).toMatchObject({ status: 'ACTIVE', nextTaskNumber: 1 });

    const task = await dataSource.getRepository(TaskEntity).save({
      organizationId: organization.id,
      projectId: project.id,
      number: 1,
      title: 'Typed Task',
    });
    expect(task.id).toMatch(UUID_V4_PATTERN);
    expect(task).toMatchObject({
      status: 'TODO',
      priority: null,
      assigneeId: null,
      dueDate: null,
    });
  });

  it('defines constraints with the intended columns and referential actions', async () => {
    const constraints = await getConstraints(dataSource);

    const expected = {
      users_organization_id_email_uq: {
        contype: 'u',
        includes: ['UNIQUE (organization_id, email)'],
      },
      users_email_uq: {
        contype: 'u',
        includes: ['UNIQUE (email)'],
      },
      organizations_slug_uq: {
        contype: 'u',
        includes: ['UNIQUE (slug)'],
      },
      users_role_valid: {
        contype: 'c',
        includes: ['role', 'ADMIN', 'MANAGER', 'MEMBER'],
      },
      organizations_slug_not_blank: {
        contype: 'c',
        includes: ['btrim', 'slug', '<>'],
      },
      users_organization_id_id_uq: {
        contype: 'u',
        includes: ['UNIQUE (organization_id, id)'],
      },
      projects_organization_id_id_uq: {
        contype: 'u',
        includes: ['UNIQUE (organization_id, id)'],
      },
      tasks_organization_id_project_id_number_uq: {
        contype: 'u',
        includes: ['UNIQUE (organization_id, project_id, number)'],
      },
      users_organization_id_fk: {
        contype: 'f',
        includes: [
          'FOREIGN KEY (organization_id)',
          'REFERENCES organizations(id)',
          'ON DELETE CASCADE',
        ],
      },
      projects_organization_id_fk: {
        contype: 'f',
        includes: [
          'FOREIGN KEY (organization_id)',
          'REFERENCES organizations(id)',
          'ON DELETE CASCADE',
        ],
      },
      tasks_organization_id_project_id_fk: {
        contype: 'f',
        includes: [
          'FOREIGN KEY (organization_id, project_id)',
          'REFERENCES projects(organization_id, id)',
          'ON UPDATE CASCADE',
          'ON DELETE CASCADE',
        ],
      },
      tasks_organization_id_assignee_id_fk: {
        contype: 'f',
        includes: [
          'FOREIGN KEY (organization_id, assignee_id)',
          'REFERENCES users(organization_id, id)',
          'ON UPDATE CASCADE',
          'ON DELETE SET NULL (assignee_id)',
        ],
      },
      tasks_created_by_id_fk: {
        contype: 'f',
        includes: [
          'FOREIGN KEY (organization_id, created_by_id)',
          'REFERENCES users(organization_id, id)',
          'ON DELETE SET NULL (created_by_id)',
        ],
      },
      organizations_name_not_blank: {
        contype: 'c',
        includes: ['btrim', 'name', '<>'],
      },
      users_email_not_blank: {
        contype: 'c',
        includes: ['btrim', 'email', '<>'],
      },
      users_email_normalized: {
        contype: 'c',
        includes: ['email', 'lower', 'btrim'],
      },
      users_name_not_blank: {
        contype: 'c',
        includes: ['btrim', 'name', '<>'],
      },
      projects_key_format: {
        contype: 'c',
        includes: ['key', '^[A-Z][A-Z0-9]{1,4}$'],
      },
      projects_name_not_blank: {
        contype: 'c',
        includes: ['btrim', 'name', '<>'],
      },
      projects_status_valid: {
        contype: 'c',
        includes: ['status', 'ACTIVE', 'ARCHIVED'],
      },
      projects_next_task_number_positive: {
        contype: 'c',
        includes: ['next_task_number', '> 0'],
      },
      tasks_title_not_blank: {
        contype: 'c',
        includes: ['btrim', 'title', '<>'],
      },
      tasks_status_valid: {
        contype: 'c',
        includes: ['status', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'],
      },
      tasks_priority_valid: {
        contype: 'c',
        includes: ['priority', 'LOW', 'MEDIUM', 'HIGH', 'URGENT'],
      },
    } as const;

    for (const [name, requirement] of Object.entries(expected)) {
      const constraint = constraints.get(name);

      expect(constraint, `missing constraint ${name}`).toBeDefined();
      expect(constraint?.contype, `constraint type for ${name}`).toBe(
        requirement.contype,
      );

      const definition = normalizeWhitespace(constraint?.definition ?? '');
      for (const fragment of requirement.includes) {
        expect(definition, `${name} should include ${fragment}`).toContain(
          fragment,
        );
      }
    }
  });

  it('defines indexes with the intended column order, direction, and predicate', async () => {
    const column = (
      name: string,
      descending = false,
      nullsFirst = false,
    ): IndexColumn => ({
      column: name,
      descending,
      nullsFirst,
    });

    const expectedColumns: Record<string, IndexColumn[]> = {
      tasks_organization_id_created_at_feed_idx: [
        column('organization_id'),
        column('created_at', true, true),
        column('id', true, true),
      ],
      tasks_organization_id_project_status_created_at_feed_idx: [
        column('organization_id'),
        column('project_id'),
        column('status'),
        column('created_at', true, true),
        column('id', true, true),
      ],
      projects_organization_id_created_at_idx: [
        column('organization_id'),
        column('created_at', true, true),
        column('id'),
      ],
      projects_organization_id_status_created_at_idx: [
        column('organization_id'),
        column('status'),
        column('created_at', true, true),
        column('id'),
      ],
      projects_organization_id_key_idx: [
        column('organization_id'),
        column('key'),
      ],
      tasks_organization_id_project_id_created_at_idx: [
        column('organization_id'),
        column('project_id'),
        column('created_at', true, true),
        column('id'),
      ],
      tasks_organization_id_project_id_status_idx: [
        column('organization_id'),
        column('project_id'),
        column('status'),
        column('number', true, true),
      ],
      tasks_organization_id_project_id_priority_idx: [
        column('organization_id'),
        column('project_id'),
        column('priority_rank'),
        column('number', true, true),
      ],
      tasks_organization_id_assignee_id_idx: [
        column('organization_id'),
        column('project_id'),
        column('assignee_id'),
      ],
      tasks_organization_id_due_date_idx: [
        column('organization_id'),
        column('project_id'),
        column('due_date', false, true),
      ],
    };

    for (const [indexName, columns] of Object.entries(expectedColumns)) {
      await expect(getIndexColumns(dataSource, indexName)).resolves.toEqual(
        columns,
      );
    }

    await expect(
      getIndexPredicate(dataSource, 'tasks_organization_id_assignee_id_idx'),
    ).resolves.toContain('assignee_id IS NOT NULL');

    await expect(
      getIndexPredicate(dataSource, 'tasks_organization_id_due_date_idx'),
    ).resolves.toBeNull();
  });

  it('orders priorities by domain rank with unset priorities first', async () => {
    const orgId = await insertOrganization(dataSource);
    const projectId = await insertProject(dataSource, orgId, 'AB');
    const priorities = ['LOW', 'URGENT', null, 'MEDIUM', 'HIGH'] as const;

    for (const [index, priority] of priorities.entries()) {
      await insertTask(dataSource, {
        organizationId: orgId,
        projectId,
        number: index + 1,
        priority,
      });
    }

    const ascending = await dataSource.query<
      { priority: string | null; priority_rank: number }[]
    >(`
      SELECT priority, priority_rank
      FROM tasks
      ORDER BY priority_rank ASC, number ASC
    `);

    expect(ascending).toEqual([
      { priority: null, priority_rank: 0 },
      { priority: 'LOW', priority_rank: 1 },
      { priority: 'MEDIUM', priority_rank: 2 },
      { priority: 'HIGH', priority_rank: 3 },
      { priority: 'URGENT', priority_rank: 4 },
    ]);

    const descending = await dataSource.query<{ priority: string | null }[]>(`
      SELECT priority
      FROM tasks
      ORDER BY priority_rank DESC, number DESC
    `);

    expect(descending.map((row) => row.priority)).toEqual([
      'URGENT',
      'HIGH',
      'MEDIUM',
      'LOW',
      null,
    ]);
  });

  it('can order due dates with unset values first, matching the in-memory repository', async () => {
    const orgId = await insertOrganization(dataSource);
    const projectId = await insertProject(dataSource, orgId, 'AB');

    await insertTask(dataSource, {
      organizationId: orgId,
      projectId,
      number: 1,
      dueDate: null,
    });
    await insertTask(dataSource, {
      organizationId: orgId,
      projectId,
      number: 2,
      dueDate: '2026-02-03T00:00:00.000Z',
    });
    await insertTask(dataSource, {
      organizationId: orgId,
      projectId,
      number: 3,
      dueDate: '2026-02-01T00:00:00.000Z',
    });
    await insertTask(dataSource, {
      organizationId: orgId,
      projectId,
      number: 4,
      dueDate: '2026-02-02T00:00:00.000Z',
    });

    const ascending = await dataSource.query<{ number: number }[]>(`
      SELECT number
      FROM tasks
      ORDER BY due_date ASC NULLS FIRST, number ASC
    `);
    expect(ascending.map((row) => row.number)).toEqual([1, 3, 4, 2]);

    const descending = await dataSource.query<{ number: number }[]>(`
      SELECT number
      FROM tasks
      ORDER BY due_date DESC NULLS LAST, number ASC
    `);
    expect(descending.map((row) => row.number)).toEqual([2, 4, 3, 1]);
  });

  it('enforces project keys as unique within an organization but reusable across organizations', async () => {
    const orgA = await insertOrganization(dataSource);
    const orgB = await insertOrganization(dataSource);

    await expect(insertProject(dataSource, orgA, 'AB')).resolves.toBeTruthy();
    await expect(insertProject(dataSource, orgA, 'AB')).rejects.toThrow(
      /projects_organization_id_key_uq/,
    );
    await expect(insertProject(dataSource, orgB, 'AB')).resolves.toBeTruthy();
  });

  it('enforces task numbers uniquely per project', async () => {
    const orgId = await insertOrganization(dataSource);
    const firstProjectId = await insertProject(dataSource, orgId, 'AB');
    const secondProjectId = await insertProject(dataSource, orgId, 'CD');

    await insertTask(dataSource, {
      organizationId: orgId,
      projectId: firstProjectId,
      number: 1,
    });

    await expect(
      insertTask(dataSource, {
        organizationId: orgId,
        projectId: firstProjectId,
        number: 1,
      }),
    ).rejects.toThrow(/tasks_organization_id_project_id_number_uq/);

    await expect(
      insertTask(dataSource, {
        organizationId: orgId,
        projectId: secondProjectId,
        number: 1,
      }),
    ).resolves.toBeTruthy();
  });

  it('rejects a project from another organization', async () => {
    const orgA = await insertOrganization(dataSource);
    const orgB = await insertOrganization(dataSource);
    const projectA = await insertProject(dataSource, orgA, 'AB');

    await expect(
      insertTask(dataSource, {
        organizationId: orgB,
        projectId: projectA,
      }),
    ).rejects.toThrow(/tasks_organization_id_project_id_fk/);
  });

  it('rejects an assignee from another organization', async () => {
    const orgA = await insertOrganization(dataSource);
    const orgB = await insertOrganization(dataSource);
    const userB = await insertUser(dataSource, orgB);
    const projectA = await insertProject(dataSource, orgA, 'AB');

    await expect(
      insertTask(dataSource, {
        organizationId: orgA,
        projectId: projectA,
        assigneeId: userB,
      }),
    ).rejects.toThrow(/tasks_organization_id_assignee_id_fk/);
  });

  it('enforces format and enum checks', async () => {
    const orgId = await insertOrganization(dataSource);
    const projectId = await insertProject(dataSource, orgId, 'AB');

    await expect(insertProject(dataSource, orgId, 'bad')).rejects.toThrow(
      /projects_key_format/,
    );
    await expect(
      insertProject(dataSource, orgId, 'CD', 'DELETED'),
    ).rejects.toThrow(/projects_status_valid/);
    await expect(
      insertTask(dataSource, {
        organizationId: orgId,
        projectId,
        status: 'CANCELLED',
      }),
    ).rejects.toThrow(/tasks_status_valid/);
    await expect(
      insertTask(dataSource, {
        organizationId: orgId,
        projectId,
        priority: 'IMPOSSIBLE',
      }),
    ).rejects.toThrow(/tasks_priority_valid/);
  });

  it('cascades deletes from organizations through users, projects, and tasks', async () => {
    const orgId = await insertOrganization(dataSource);
    const userId = await insertUser(dataSource, orgId);
    const projectId = await insertProject(dataSource, orgId, 'AB');
    await insertTask(dataSource, {
      organizationId: orgId,
      projectId,
      assigneeId: userId,
    });

    await dataSource.query('DELETE FROM organizations WHERE id = $1', [orgId]);

    await expect(rowCounts(dataSource)).resolves.toEqual({
      organizations: '0',
      projects: '0',
      tasks: '0',
      users: '0',
    });
  });

  it('cascades tasks when their project is deleted', async () => {
    const orgId = await insertOrganization(dataSource);
    const userId = await insertUser(dataSource, orgId);
    const projectId = await insertProject(dataSource, orgId, 'AB');
    await insertTask(dataSource, {
      organizationId: orgId,
      projectId,
      assigneeId: userId,
    });

    await dataSource.query('DELETE FROM projects WHERE id = $1', [projectId]);

    await expect(rowCounts(dataSource)).resolves.toEqual({
      organizations: '1',
      projects: '0',
      tasks: '0',
      users: '1',
    });
  });

  it('nulls the assignee column without deleting the task when a user is deleted', async () => {
    const orgId = await insertOrganization(dataSource);
    const userId = await insertUser(dataSource, orgId);
    const projectId = await insertProject(dataSource, orgId, 'AB');
    const taskId = await insertTask(dataSource, {
      organizationId: orgId,
      projectId,
      assigneeId: userId,
    });

    await dataSource.query('DELETE FROM users WHERE id = $1', [userId]);

    const tasks = await dataSource.query<
      { id: string; organization_id: string; assignee_id: string | null }[]
    >('SELECT id, organization_id, assignee_id FROM tasks');

    expect(tasks).toEqual([
      { id: taskId, organization_id: orgId, assignee_id: null },
    ]);
  });

  it('nulls only created_by_id without deleting the task or clearing the tenant when the creator is deleted', async () => {
    const orgId = await insertOrganization(dataSource);
    const creatorId = await insertUser(dataSource, orgId);
    const projectId = await insertProject(dataSource, orgId, 'AB');
    const legacyTaskId = await insertTask(dataSource, {
      organizationId: orgId,
      projectId,
      number: 1,
    });
    const attributedTaskId = await insertTask(dataSource, {
      organizationId: orgId,
      projectId,
      number: 2,
      createdById: creatorId,
    });

    // Legacy rows predating attribution keep a null creator.
    const before = await dataSource.query<
      { id: string; created_by_id: string | null }[]
    >('SELECT id, created_by_id FROM tasks ORDER BY number');
    expect(before).toEqual([
      { id: legacyTaskId, created_by_id: null },
      { id: attributedTaskId, created_by_id: creatorId },
    ]);

    await dataSource.query('DELETE FROM users WHERE id = $1', [creatorId]);

    const tasks = await dataSource.query<
      { id: string; organization_id: string; created_by_id: string | null }[]
    >('SELECT id, organization_id, created_by_id FROM tasks ORDER BY number');

    expect(tasks).toEqual([
      { id: legacyTaskId, organization_id: orgId, created_by_id: null },
      { id: attributedTaskId, organization_id: orgId, created_by_id: null },
    ]);
  });

  it('applies deterministic seed data repeatedly and restores changed rows', async () => {
    await seedDatabase(dataSource);
    const firstRun = await rowCounts(dataSource);

    expect(firstRun).toEqual({
      organizations: '5',
      projects: '20',
      tasks: '100000',
      users: '50',
    });

    const [taskSample] = await dataSource.query<
      {
        id: string;
        project_id: string;
        number: number;
        priority: string | null;
        title: string;
      }[]
    >(`
        SELECT id, project_id, number, priority, title
        FROM tasks
        ORDER BY organization_id, project_id, number
        LIMIT 1
      `);
    const [projectSample] = await dataSource.query<
      { id: string; name: string; key: string }[]
    >(
      `SELECT id, name, "key" FROM projects ORDER BY organization_id, "key" LIMIT 1`,
    );

    expect(taskSample.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(projectSample.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );

    await dataSource.query(
      `UPDATE projects SET name = 'Changed by test' WHERE id = $1`,
      [projectSample.id],
    );
    await dataSource.query(
      `UPDATE tasks SET priority = 'LOW', title = 'Changed by test' WHERE id = $1`,
      [taskSample.id],
    );

    await seedDatabase(dataSource);

    const [project] = await dataSource.query<{ name: string }[]>(
      'SELECT name FROM projects WHERE id = $1',
      [projectSample.id],
    );
    const [task] = await dataSource.query<
      { priority: string | null; title: string }[]
    >('SELECT priority, title FROM tasks WHERE id = $1', [taskSample.id]);

    expect(project.name).toBe(projectSample.name);
    expect(task.priority).toBe(taskSample.priority);
    expect(task.title).toBe(taskSample.title);
    await expect(rowCounts(dataSource)).resolves.toEqual(firstRun);
  }, 120000);
});
