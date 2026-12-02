import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';

import { InitialSchema1764585600000 } from './1764585600000-InitialSchema.js';

describe('InitialSchema migration', () => {
  it('refuses to be reversed', async () => {
    const migration = new InitialSchema1764585600000();

    await expect(migration.down({} as QueryRunner)).rejects.toThrow(
      /forward-only/i,
    );
  });
});
