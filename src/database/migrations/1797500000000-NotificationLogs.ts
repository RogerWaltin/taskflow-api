import type { MigrationInterface, QueryRunner } from 'typeorm';

export class NotificationLogs1797500000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE notification_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL,
        task_id uuid NOT NULL,
        recipient_user_id uuid NOT NULL,
        idempotency_key varchar(255) NOT NULL,
        status varchar(16) NOT NULL DEFAULT 'processing',
        sent_at timestamptz(3),
        created_at timestamptz(3) NOT NULL DEFAULT now(),
        updated_at timestamptz(3) NOT NULL DEFAULT now(),
        CONSTRAINT notification_logs_org_idempotency_uq
          UNIQUE (organization_id, idempotency_key),
        CONSTRAINT notification_logs_status_valid
          CHECK (status IN ('processing', 'sent', 'failed')),
        CONSTRAINT notification_logs_organization_id_fk
          FOREIGN KEY (organization_id)
          REFERENCES organizations(id) ON DELETE CASCADE
      )
    `);

    await queryRunner.query(
      'CREATE INDEX notification_logs_organization_id_task_id_idx ON notification_logs(organization_id, task_id)',
    );
  }

  async down(_queryRunner: QueryRunner): Promise<void> {
    throw new Error(
      'NotificationLogs is forward-only; create a new migration to change this schema.',
    );
  }
}
