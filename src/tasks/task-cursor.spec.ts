import { describe, expect, it } from 'vitest';

import { decodeTaskCursor, encodeTaskCursor } from './task-cursor.js';

describe('task cursor', () => {
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  it('round-trips a millisecond timestamp', () => {
    const cursor = { createdAt: '2026-12-01T12:00:00.123Z', id };
    expect(decodeTaskCursor(encodeTaskCursor(cursor))).toEqual(cursor);
  });

  it('round-trips a PostgreSQL microsecond timestamp', () => {
    const cursor = { createdAt: '2026-12-01T12:00:00.123456Z', id };
    expect(decodeTaskCursor(encodeTaskCursor(cursor))).toEqual(cursor);
  });

  it('normalizes uppercase UUIDs to PostgreSQL canonical form', () => {
    const cursor = {
      createdAt: '2026-12-01T12:00:00.123456Z',
      id: 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA',
    };
    expect(decodeTaskCursor(encodeTaskCursor(cursor))).toEqual({
      ...cursor,
      id: cursor.id.toLowerCase(),
    });
  });

  it('rejects malformed timestamps and identifiers', () => {
    expect(() => decodeTaskCursor('not-base64url!')).toThrow();
    expect(() =>
      decodeTaskCursor(
        Buffer.from(
          JSON.stringify({
            createdAt: '2026-12-01T12:00:00.1234567Z',
            id,
          }),
        ).toString('base64url'),
      ),
    ).toThrow();
    expect(() =>
      decodeTaskCursor(
        Buffer.from(
          JSON.stringify({
            createdAt: '2026-12-01T12:00:00.123456Z',
            id: 'not-a-uuid',
          }),
        ).toString('base64url'),
      ),
    ).toThrow();
  });
});
