import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds account fields without rewriting earlier, already-applied migrations.
 * Legacy accounts are disabled and receive a non-usable password sentinel.
 */
export class PhaseFourAuthFoundation1797244200000
  implements MigrationInterface
{
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE organizations
      ADD COLUMN slug VARCHAR(120)
    `);

    await queryRunner.query(`
      UPDATE organizations
      SET slug = COALESCE(
        NULLIF(
          left(
            trim(
              both '-' from regexp_replace(
                lower(btrim(name)),
                '[^a-z0-9]+',
                '-',
                'g'
              )
            ),
            100
          ),
          ''
        ),
        'organization'
      ) || '-' || substr(id::text, 1, 8)
    `);

    await queryRunner.query(`
      ALTER TABLE organizations
      ALTER COLUMN slug SET NOT NULL
    `);
    await queryRunner.query(`
      ALTER TABLE organizations
      ALTER COLUMN slug SET DEFAULT (
        'organization-' || substr(gen_random_uuid()::text, 1, 8)
      )
    `);
    await queryRunner.query(`
      ALTER TABLE organizations
      ADD CONSTRAINT organizations_slug_uq UNIQUE (slug)
    `);
    await queryRunner.query(`
      ALTER TABLE organizations
      ADD CONSTRAINT organizations_slug_not_blank CHECK (btrim(slug) <> '')
    `);

    await queryRunner.query(`
      ALTER TABLE users
      ADD COLUMN password_hash VARCHAR(255) DEFAULT '!legacy-account-disabled!'
    `);
    await queryRunner.query(`
      UPDATE users
      SET password_hash = '!legacy-account-disabled!'
      WHERE password_hash IS NULL
    `);
    await queryRunner.query(`
      ALTER TABLE users
      ALTER COLUMN password_hash SET NOT NULL
    `);

    await queryRunner.query(`
      ALTER TABLE users
      ADD COLUMN role VARCHAR(16) NOT NULL DEFAULT 'MEMBER'
    `);
    await queryRunner.query(`
      ALTER TABLE users
      ADD CONSTRAINT users_role_valid
      CHECK (role IN ('ADMIN', 'MANAGER', 'MEMBER'))
    `);
    await queryRunner.query(`
      ALTER TABLE users
      ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT FALSE
    `);

    // Email-only login requires global uniqueness. Fail clearly if legacy
    // accounts already share an address across different organizations.
    const duplicates = await queryRunner.query(`
      SELECT email
      FROM users
      GROUP BY email
      HAVING COUNT(*) > 1
      LIMIT 1
    `);
    if (duplicates.length > 0) {
      throw new Error(
        'Cannot add users_email_uq: duplicate email addresses exist across organizations. Resolve them before applying this migration.',
      );
    }

    await queryRunner.query(`
      ALTER TABLE users
      ADD CONSTRAINT users_email_uq UNIQUE (email)
    `);
  }

  async down(_queryRunner: QueryRunner): Promise<void> {
    throw new Error(
      'PhaseFourAuthFoundation is forward-only; create a new migration to change this schema.',
    );
  }
}
