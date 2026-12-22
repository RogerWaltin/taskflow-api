import { ValidationFailedException } from '../errors/app.exception.js';
import { describe, expect, it } from 'vitest';

import { ParseSortPipe } from './parse-sort.pipe.js';

describe('ParseSortPipe', () => {
  const projectPipe = new ParseSortPipe(
    ['name', 'key', 'createdAt'] as const,
    '-createdAt',
  );
  const taskPipe = new ParseSortPipe(
    ['number', 'priority', 'dueDate', 'createdAt'] as const,
    '-number',
  );

  it('uses the configured default when sort is omitted', () => {
    expect(projectPipe.transform(undefined)).toEqual([
      { field: 'createdAt', direction: 'desc' },
    ]);
  });

  it('parses multiple fields and descending direction', () => {
    expect(taskPipe.transform('-priority,createdAt')).toEqual([
      { field: 'priority', direction: 'desc' },
      { field: 'createdAt', direction: 'asc' },
    ]);
  });

  it('includes the configured allow-list in unsupported-field errors', () => {
    const capture = (transform: () => unknown): string => {
      try {
        transform();
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationFailedException);
        const details = (error as ValidationFailedException).details;
        return details?.[0]?.errors[0] ?? '';
      }
      throw new Error('expected transform to throw');
    };

    expect(capture(() => projectPipe.transform('password'))).toContain(
      'Allowed fields: name, key, createdAt',
    );
    expect(capture(() => taskPipe.transform('password'))).toContain(
      'Allowed fields: number, priority, dueDate, createdAt',
    );
  });

  it.each([
    'password',
    'name,name',
    'name,-name',
    'name,,key',
    'name,key,createdAt,createdAt',
  ])('rejects invalid sort syntax: %s', (sort) => {
    expect(() => projectPipe.transform(sort)).toThrow(
      ValidationFailedException,
    );
  });
});
