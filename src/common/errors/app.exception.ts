import { HttpException, HttpStatus } from '@nestjs/common';

/** One validation failure for one field, in Error Envelope v2 shape. */
export interface ErrorDetail {
  field: string;
  errors: string[];
}

/**
 * The stable machine-readable codes of Error Envelope v2 (curriculum
 * §5.3). A code is never reused for a different meaning: clients switch
 * on `code`, not on the human-readable message or the status alone.
 */
export const ErrorCodes = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  MALFORMED_JSON: 'MALFORMED_JSON',
  UNSUPPORTED_MEDIA_TYPE: 'UNSUPPORTED_MEDIA_TYPE',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  PROJECT_ARCHIVED: 'PROJECT_ARCHIVED',
  LAST_ADMIN: 'LAST_ADMIN',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  INVALID_STATUS_TRANSITION: 'INVALID_STATUS_TRANSITION',
  ASSIGNEE_NOT_IN_ORGANIZATION: 'ASSIGNEE_NOT_IN_ORGANIZATION',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

/**
 * Base application exception. Services throw AppException subclasses
 * (C5.6), never raw Nest HttpExceptions and never strings, so the global
 * filter can render one predictable envelope for every failure.
 */
export class AppException extends HttpException {
  readonly code: ErrorCode;
  readonly details?: ErrorDetail[];

  constructor(
    status: HttpStatus,
    code: ErrorCode,
    message: string,
    details?: ErrorDetail[],
  ) {
    super(message, status);
    this.code = code;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

export class ValidationFailedException extends AppException {
  constructor(details?: ErrorDetail[], message = 'Request validation failed') {
    super(
      HttpStatus.BAD_REQUEST,
      ErrorCodes.VALIDATION_FAILED,
      message,
      details,
    );
  }
}

export class MalformedJsonException extends AppException {
  constructor(message = 'Request body is not valid JSON') {
    super(HttpStatus.BAD_REQUEST, ErrorCodes.MALFORMED_JSON, message);
  }
}

export class UnauthenticatedException extends AppException {
  constructor(message: string) {
    super(HttpStatus.UNAUTHORIZED, ErrorCodes.UNAUTHENTICATED, message);
  }
}

export class ForbiddenAppException extends AppException {
  constructor(message: string) {
    super(HttpStatus.FORBIDDEN, ErrorCodes.FORBIDDEN, message);
  }
}

export class NotFoundAppException extends AppException {
  constructor(message: string) {
    super(HttpStatus.NOT_FOUND, ErrorCodes.NOT_FOUND, message);
  }
}

export class ConflictAppException extends AppException {
  constructor(message: string, details?: ErrorDetail[]) {
    super(HttpStatus.CONFLICT, ErrorCodes.CONFLICT, message, details);
  }
}

export class ProjectArchivedException extends AppException {
  constructor(message: string) {
    super(HttpStatus.CONFLICT, ErrorCodes.PROJECT_ARCHIVED, message);
  }
}

export class LastAdminException extends AppException {
  constructor(
    message = 'Cannot demote the last active administrator of this organization',
  ) {
    super(HttpStatus.CONFLICT, ErrorCodes.LAST_ADMIN, message);
  }
}

export class InvalidStatusTransitionException extends AppException {
  constructor(message: string) {
    super(
      HttpStatus.UNPROCESSABLE_ENTITY,
      ErrorCodes.INVALID_STATUS_TRANSITION,
      message,
    );
  }
}

export class AssigneeNotInOrganizationException extends AppException {
  constructor(
    message = 'Assignee was not found in this organization',
    details?: ErrorDetail[],
  ) {
    super(
      HttpStatus.UNPROCESSABLE_ENTITY,
      ErrorCodes.ASSIGNEE_NOT_IN_ORGANIZATION,
      message,
      details,
    );
  }
}

export class PayloadTooLargeException extends AppException {
  constructor(message = 'Request body is too large') {
    super(HttpStatus.PAYLOAD_TOO_LARGE, ErrorCodes.PAYLOAD_TOO_LARGE, message);
  }
}
