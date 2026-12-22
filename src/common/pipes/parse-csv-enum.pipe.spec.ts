import { ValidationFailedException } from '../errors/app.exception.js';
import { describe, expect, it } from 'vitest';

import { ParseCsvEnumPipe } from './parse-csv-enum.pipe.js';

const TaskStatus = {
  TODO: 'TODO',
  IN_PROGRESS: 'IN_PROGRESS',
  IN_REVIEW: 'IN_REVIEW',
  DONE: 'DONE',
} as const;

describe('ParseCsvEnumPipe', () => {
  const pipe = new ParseCsvEnumPipe(TaskStatus);

  it('returns undefined when the optional query value is omitted', () => {
    expect(pipe.transform(undefined)).toBeUndefined();
  });

  it('parses a single allowed enum value', () => {
    expect(pipe.transform('TODO')).toEqual(['TODO']);
  });

  it('parses multiple comma-separated enum values', () => {
    expect(pipe.transform('TODO,IN_PROGRESS')).toEqual(['TODO', 'IN_PROGRESS']);
  });

  it('removes duplicate values while preserving their first-seen order', () => {
    expect(pipe.transform('TODO,IN_PROGRESS,TODO')).toEqual([
      'TODO',
      'IN_PROGRESS',
    ]);
  });

  it.each(['TODO,INVALID', 'todo', 'TODO,'])(
    'rejects invalid enum input: %s',
    (value) => {
      expect(() => pipe.transform(value)).toThrow(ValidationFailedException);
    },
  );

  it('rejects repeated query parameters represented as an array', () => {
    expect(() => pipe.transform(['TODO', 'DONE'])).toThrow(
      ValidationFailedException,
    );
  });
});
