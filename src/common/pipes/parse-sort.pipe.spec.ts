import { BadRequestException } from '@nestjs/common';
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
    expect(() => projectPipe.transform('password')).toThrow(
      'Allowed fields: name, key, createdAt',
    );
    expect(() => taskPipe.transform('password')).toThrow(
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
    expect(() => projectPipe.transform(sort)).toThrow(BadRequestException);
  });
});
