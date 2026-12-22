import { ValidationFailedException } from '../common/errors/app.exception.js';

export interface TaskCursor {
  createdAt: string;
  id: string;
}

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function decodeTaskCursor(value: unknown): TaskCursor | undefined {
  if (value === undefined) return undefined;
  try {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) {
      throw new Error('Invalid base64url');
    }
    const parsed: unknown = JSON.parse(
      Buffer.from(value, 'base64url').toString('utf8'),
    );
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('createdAt' in parsed) ||
      !('id' in parsed) ||
      typeof parsed.createdAt !== 'string' ||
      typeof parsed.id !== 'string' ||
      !UUID_V4.test(parsed.id) ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.(?:\d{3}|\d{6})Z$/.test(
        parsed.createdAt,
      ) ||
      Number.isNaN(Date.parse(parsed.createdAt)) ||
      new Date(parsed.createdAt).toISOString().slice(0, 23) !==
        parsed.createdAt.slice(0, 23)
    )
      throw new Error('Invalid cursor payload');
    return { createdAt: parsed.createdAt, id: parsed.id.toLowerCase() };
  } catch {
    throw new ValidationFailedException([
      { field: 'cursor', errors: ['Invalid task cursor'] },
    ]);
  }
}

export function encodeTaskCursor(cursor: TaskCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}
