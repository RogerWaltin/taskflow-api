import { describe, expect, it } from 'vitest';

import { PasswordHasher } from './password-hasher.service.js';

describe('PasswordHasher', () => {
  const hasher = new PasswordHasher();

  it('creates an Argon2id PHC hash and verifies the original password', async () => {
    const hash = await hasher.hash('correct-horse-battery-staple');

    expect(hash).toContain('$argon2id$');
    await expect(
      hasher.verify(hash, 'correct-horse-battery-staple'),
    ).resolves.toBe(true);
  });

  it('does not verify a different password', async () => {
    const hash = await hasher.hash('correct-horse-battery-staple');

    await expect(hasher.verify(hash, 'incorrect-password')).resolves.toBe(
      false,
    );
  });
});
