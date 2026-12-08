import {
  HttpException,
  HttpStatus,
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { json } from 'express';
import type { ValidationError } from 'class-validator';

function flattenValidationErrors(
  errors: ValidationError[],
  parent = '',
): string[] {
  return errors.flatMap((error) => {
    const property = parent ? `${parent}.${error.property}` : error.property;
    const own = Object.values(error.constraints ?? {}).map(
      (message) => `${property} ${message}`,
    );
    return [...own, ...flattenValidationErrors(error.children ?? [], property)];
  });
}

const PROTOTYPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function configureApp(app: INestApplication): void {
  // Global API prefix
  app.setGlobalPrefix('api');

  // URI versioning
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  // Reject prototype-sensitive JSON keys while parsing, before class-
  // transformer can discard them and before any controller is reached.
  app.use(
    json({
      limit: '256kb',
      reviver(key, value) {
        if (PROTOTYPE_KEYS.has(key)) {
          throw Object.assign(
            new Error('Prototype-sensitive properties are not allowed'),
            { status: 400 },
          );
        }
        return value;
      },
    }),
  );

  // Global validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: false,
      },
      exceptionFactory: (errors) => {
        const messages = flattenValidationErrors(errors);
        // The Phase 3 bulk endpoint uses 422 for item-level validation so
        // clients can distinguish a well-formed request with invalid items.
        const isBulkTaskPayload = errors.some((error) => error.property === 'tasks');
        const status = isBulkTaskPayload
          ? HttpStatus.UNPROCESSABLE_ENTITY
          : HttpStatus.BAD_REQUEST;
        return new HttpException(
          {
            statusCode: status,
            error: isBulkTaskPayload ? 'Unprocessable Entity' : 'Bad Request',
            message: messages,
          },
          status,
        );
      },
    }),
  );
}
