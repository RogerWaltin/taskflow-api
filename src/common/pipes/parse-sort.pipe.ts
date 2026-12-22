import { Injectable, PipeTransform } from '@nestjs/common';

import { ValidationFailedException } from '../errors/app.exception.js';
import type { SortTerm } from '../sorting.js';

function sortValidationError(message: string): ValidationFailedException {
  return new ValidationFailedException([{ field: 'sort', errors: [message] }]);
}

@Injectable()
export class ParseSortPipe<Field extends string> implements PipeTransform<
  unknown,
  SortTerm<Field>[]
> {
  constructor(
    private readonly allowedFields: readonly Field[],
    private readonly defaultSort: string,
  ) {}

  transform(value: unknown): SortTerm<Field>[] {
    const sort = value ?? this.defaultSort;

    if (typeof sort !== 'string') {
      throw sortValidationError('sort must be a comma-separated string');
    }

    const requestedTerms = sort.split(',');

    if (requestedTerms.length > 3) {
      throw sortValidationError('sort cannot contain more than 3 fields');
    }

    const seenFields = new Set<Field>();

    return requestedTerms.map((requestedTerm) => {
      const descending = requestedTerm.startsWith('-');
      const fieldName = descending ? requestedTerm.slice(1) : requestedTerm;
      const field = this.allowedFields.find(
        (allowedField) => allowedField === fieldName,
      );

      if (!field) {
        throw sortValidationError(
          `Unsupported sort field "${fieldName || '(empty)'}". Allowed fields: ${this.allowedFields.join(', ')}.`,
        );
      }

      if (seenFields.has(field)) {
        throw sortValidationError(
          `Sort field "${field}" cannot be specified more than once`,
        );
      }

      seenFields.add(field);
      return {
        field,
        direction: descending ? 'desc' : 'asc',
      };
    });
  }
}
