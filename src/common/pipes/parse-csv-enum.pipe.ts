import { Injectable, PipeTransform } from '@nestjs/common';

import { ValidationFailedException } from '../errors/app.exception.js';

@Injectable()
export class ParseCsvEnumPipe<
  EnumValues extends Record<string, string>,
> implements PipeTransform<
  unknown,
  EnumValues[keyof EnumValues][] | undefined
> {
  constructor(private readonly enumValues: EnumValues) {}

  transform(value: unknown): EnumValues[keyof EnumValues][] | undefined {
    if (value === undefined) {
      return undefined;
    }

    if (typeof value !== 'string') {
      throw new ValidationFailedException([
        {
          field: 'value',
          errors: ['Value must be a comma-separated string'],
        },
      ]);
    }

    const allowedValues: readonly string[] = Object.values(this.enumValues);
    const requestedValues = value.split(',');

    for (const requestedValue of requestedValues) {
      if (!allowedValues.includes(requestedValue)) {
        throw new ValidationFailedException([
          {
            field: 'value',
            errors: [
              `Invalid value "${requestedValue}". Allowed values: ${allowedValues.join(', ')}.`,
            ],
          },
        ]);
      }
    }

    return [...new Set(requestedValues)] as EnumValues[keyof EnumValues][];
  }
}
