import type { MigrationInterface, QueryRunner } from 'typeorm';

// gen_random_uuid() is part of PostgreSQL 13+ core, so the schema does not
// depend on the uuid-ossp or pgcrypto extensions being installed.
const STATEMENTS: readonly string[] = [
  `CREATE TABLE organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(120) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT organizations_name_not_blank CHECK (btrim(name) <> '')
  )`,
  `CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    email VARCHAR(320) NOT NULL,
    name VARCHAR(120) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT users_organization_id_fk
      FOREIGN KEY (organization_id)
      REFERENCES organizations (id)
      ON DELETE CASCADE,
    CONSTRAINT users_organization_id_email_uq
      UNIQUE (organization_id, email),
    CONSTRAINT users_organization_id_id_uq
      UNIQUE (organization_id, id),
    CONSTRAINT users_email_not_blank CHECK (btrim(email) <> ''),
    CONSTRAINT users_email_normalized CHECK (email = lower(btrim(email))),
    CONSTRAINT users_name_not_blank CHECK (btrim(name) <> '')
  )`,
  `CREATE TABLE projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    "key" VARCHAR(5) NOT NULL,
    name VARCHAR(120) NOT NULL,
    description VARCHAR(2000),
    status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    next_task_number INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT projects_organization_id_fk
      FOREIGN KEY (organization_id)
      REFERENCES organizations (id)
      ON DELETE CASCADE,
    CONSTRAINT projects_organization_id_id_uq
      UNIQUE (organization_id, id),
    CONSTRAINT projects_key_format CHECK ("key" ~ '^[A-Z][A-Z0-9]{1,4}$'),
    CONSTRAINT projects_name_not_blank CHECK (btrim(name) <> ''),
    CONSTRAINT projects_status_valid CHECK (status IN ('ACTIVE', 'ARCHIVED')),
    CONSTRAINT projects_next_task_number_positive CHECK (next_task_number > 0)
  )`,
  `CREATE TABLE tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    project_id UUID NOT NULL,
    number INTEGER NOT NULL,
    title VARCHAR(200) NOT NULL,
    description VARCHAR(10000),
    status VARCHAR(16) NOT NULL DEFAULT 'TODO',
    priority VARCHAR(16),
    priority_rank SMALLINT GENERATED ALWAYS AS (
      (CASE priority
        WHEN 'LOW' THEN 1
        WHEN 'MEDIUM' THEN 2
        WHEN 'HIGH' THEN 3
        WHEN 'URGENT' THEN 4
        ELSE 0
      END)::smallint
    ) STORED,
    assignee_id UUID,
    due_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT tasks_organization_id_project_id_fk
      FOREIGN KEY (organization_id, project_id)
      REFERENCES projects (organization_id, id)
      MATCH SIMPLE
      ON UPDATE CASCADE
      ON DELETE CASCADE,
    CONSTRAINT tasks_organization_id_assignee_id_fk
      FOREIGN KEY (organization_id, assignee_id)
      REFERENCES users (organization_id, id)
      MATCH SIMPLE
      ON UPDATE CASCADE
      ON DELETE SET NULL (assignee_id),
    CONSTRAINT tasks_organization_id_project_id_number_uq
      UNIQUE (organization_id, project_id, number),
    CONSTRAINT tasks_title_not_blank CHECK (btrim(title) <> ''),
    CONSTRAINT tasks_status_valid
      CHECK (status IN ('TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE')),
    CONSTRAINT tasks_priority_valid
      CHECK (priority IS NULL OR priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT'))
  )`,
  `CREATE INDEX projects_organization_id_created_at_idx
    ON projects (organization_id, created_at DESC, id)`,
  `CREATE INDEX projects_organization_id_status_created_at_idx
    ON projects (organization_id, status, created_at DESC, id)`,
  `CREATE INDEX projects_organization_id_key_idx
    ON projects (organization_id, "key")`,
  `CREATE INDEX tasks_organization_id_project_id_created_at_idx
    ON tasks (organization_id, project_id, created_at DESC, id)`,
  `CREATE INDEX tasks_organization_id_project_id_status_idx
    ON tasks (organization_id, project_id, status, number DESC)`,
  `CREATE INDEX tasks_organization_id_project_id_priority_idx
    ON tasks (organization_id, project_id, priority_rank, number DESC)`,
  `CREATE INDEX tasks_organization_id_assignee_id_idx
    ON tasks (organization_id, project_id, assignee_id)
    WHERE assignee_id IS NOT NULL`,
  `CREATE INDEX tasks_organization_id_due_date_idx
    ON tasks (organization_id, project_id, due_date ASC NULLS FIRST)`,
];

export class InitialSchema1764585600000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    for (const statement of STATEMENTS) {
      await queryRunner.query(statement);
    }
  }

  async down(_queryRunner: QueryRunner): Promise<void> {
    throw new Error(
      'InitialSchema is a forward-only migration; create a new migration to change this schema.',
    );
  }
}
