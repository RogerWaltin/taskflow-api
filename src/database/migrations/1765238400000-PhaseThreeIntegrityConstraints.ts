import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds Phase 3 integrity rules without rewriting the already-committed
 * InitialSchema migration.
 */
export class PhaseThreeIntegrityConstraints1765238400000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE tasks
      ADD CONSTRAINT tasks_number_positive CHECK (number > 0)
    `);
    await queryRunner.query(`
      ALTER TABLE projects
      ADD CONSTRAINT projects_organization_id_key_uq UNIQUE (organization_id, "key")
    `);
  }

  async down(_queryRunner: QueryRunner): Promise<void> {
    throw new Error(
      'PhaseThreeIntegrityConstraints is forward-only; create a new migration to change this schema.',
    );
  }
}
