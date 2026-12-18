import { describe, expect, it } from 'vitest';

import { UserRole } from './user-role.enum.js';
import { toUserResponse } from './users.mapper.js';
import type { UserRecord } from './users.types.js';

describe('toUserResponse', () => {
  it('maps exactly the public fields and nothing else', () => {
    const record = {
      id: '11111111-1111-4111-8111-111111111111',
      organizationId: '22222222-2222-4222-8222-222222222222',
      email: 'member@example.com',
      name: 'Example Member',
      role: UserRole.MEMBER,
      isActive: true,
      createdAt: '2026-12-18T10:00:00.000Z',
      updatedAt: '2026-12-18T10:00:00.000Z',
      // Simulates a field that must never leak if it appears on the record.
      passwordHash: '$argon2id$must-not-leak',
      tokenHash: 'must-not-leak',
    } as unknown as UserRecord;

    const result = toUserResponse(record);

    expect(result).toEqual({
      id: record.id,
      email: 'member@example.com',
      name: 'Example Member',
      role: UserRole.MEMBER,
      isActive: true,
      createdAt: '2026-12-18T10:00:00.000Z',
      updatedAt: '2026-12-18T10:00:00.000Z',
    });
    expect(result).not.toHaveProperty('organizationId');
    expect(result).not.toHaveProperty('passwordHash');
    expect(result).not.toHaveProperty('tokenHash');
  });
});
