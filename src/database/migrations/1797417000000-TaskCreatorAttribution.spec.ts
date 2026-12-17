import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';

import { TaskCreatorAttribution1797417000000 } from './1797417000000-TaskCreatorAttribution.js';

describe('TaskCreatorAttribution migration', () => {
  it('refuses to be reversed', async () => {
    const migration = new TaskCreatorAttribution1797417000000();

    await expect(migration.down({} as QueryRunner)).rejects.toThrow(
      /forward-only/i,
    );
  });
});
