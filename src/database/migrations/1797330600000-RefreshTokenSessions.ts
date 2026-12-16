import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RefreshTokenSessions1797330600000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE refresh_tokens (
        id uuid PRIMARY KEY,
        user_id uuid NOT NULL,
        family_id uuid NOT NULL,
        token_hash char(64) NOT NULL,
        expires_at timestamptz(3) NOT NULL,
        used_at timestamptz(3),
        revoked_at timestamptz(3),
        created_at timestamptz(3) NOT NULL DEFAULT now(),
        CONSTRAINT refresh_tokens_token_hash_uq UNIQUE (token_hash),
        CONSTRAINT refresh_tokens_user_id_fk FOREIGN KEY (user_id)
          REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    await queryRunner.query(
      'CREATE INDEX refresh_tokens_user_id_idx ON refresh_tokens(user_id)',
    );
    await queryRunner.query(
      'CREATE INDEX refresh_tokens_family_id_idx ON refresh_tokens(family_id)',
    );
  }

  async down(_queryRunner: QueryRunner): Promise<void> {
    throw new Error(
      'RefreshTokenSessions is forward-only; create a new migration to change this schema.',
    );
  }
}
