import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds indexes for the organization-wide task feed and its project/status
 * filtered variant. This is a forward-only migration; existing indexes remain
 * because they serve the offset-paginated project task list.
 */
export class TaskFeedIndexes1765238401000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE INDEX tasks_organization_id_created_at_feed_idx
      ON tasks (organization_id, created_at DESC, id DESC)
    `);
    await queryRunner.query(`
      CREATE INDEX tasks_organization_id_project_status_created_at_feed_idx
      ON tasks (organization_id, project_id, status, created_at DESC, id DESC)
    `);
  }

  async down(_queryRunner: QueryRunner): Promise<void> {
    throw new Error(
      'TaskFeedIndexes is forward-only; create a new migration to change these indexes.',
    );
  }
}
