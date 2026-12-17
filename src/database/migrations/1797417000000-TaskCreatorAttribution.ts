import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds nullable creator attribution to tasks.
 *
 * Existing rows keep created_by_id = NULL (they predate authenticated
 * creation). The foreign key is composite on (organization_id,
 * created_by_id) like the assignee FK, so the creator must belong to the
 * task's organization. The column-list form ON DELETE SET NULL
 * (created_by_id) guarantees only created_by_id is nulled when a user is
 * deleted — never organization_id — and null creators pass MATCH SIMPLE.
 * No index: no query filters by creator yet.
 */
export class TaskCreatorAttribution1797417000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE tasks ADD COLUMN created_by_id uuid');
    await queryRunner.query(`
      ALTER TABLE tasks
      ADD CONSTRAINT tasks_created_by_id_fk
      FOREIGN KEY (organization_id, created_by_id)
      REFERENCES users(organization_id, id)
      ON DELETE SET NULL (created_by_id)
    `);
  }

  async down(_queryRunner: QueryRunner): Promise<void> {
    throw new Error(
      'TaskCreatorAttribution is forward-only; create a new migration to change this schema.',
    );
  }
}
