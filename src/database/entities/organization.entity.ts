import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

@Entity('organizations')
@Unique('organizations_slug_uq', ['slug'])
@Check('organizations_name_not_blank', `btrim(name) <> ''`)
@Check('organizations_slug_not_blank', `btrim(slug) <> ''`)
export class OrganizationEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ name: 'name', type: 'varchar', length: 120 })
  name!: string;

  @Column({
    name: 'slug',
    type: 'varchar',
    length: 120,
    default: () =>
      "('organization-' || substr(gen_random_uuid()::text, 1, 8))",
  })
  slug!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
