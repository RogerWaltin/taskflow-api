import { timingSafeEqual } from 'node:crypto';
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

enum NodeEnv {
  DEVELOPMENT = 'development',
  TEST = 'test',
  PRODUCTION = 'production',
}

enum LogLevel {
  FATAL = 'fatal',
  ERROR = 'error',
  WARN = 'warn',
  INFO = 'info',
  DEBUG = 'debug',
  TRACE = 'trace',
  SILENT = 'silent',
}

class EnvironmentVariables {
  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.DEVELOPMENT;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL: string;

  @IsString()
  @IsNotEmpty()
  REDIS_URL: string;

  @IsString()
  @IsNotEmpty()
  QUEUE_REDIS_URL: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  CACHE_TTL_SECONDS = 60;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  QUEUE_ATTEMPTS = 5;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  QUEUE_BACKOFF_MS = 2000;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 3000;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  DEFAULT_PAGE_SIZE = 20;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  MAX_PAGE_SIZE = 100;

  @IsString()
  @MinLength(32)
  JWT_ACCESS_SECRET: string;

  @IsString()
  @MinLength(32)
  JWT_REFRESH_SECRET: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(86400)
  JWT_ACCESS_TTL_SECONDS = 900;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2592000)
  JWT_REFRESH_TTL_SECONDS = 604800;

  @IsString()
  @IsNotEmpty()
  JWT_ISSUER = 'taskflow';

  @IsString()
  @IsNotEmpty()
  JWT_AUDIENCE = 'taskflow-api';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  AUTH_RATE_LIMIT_MAX = 10;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  AUTH_RATE_LIMIT_WINDOW_SECONDS = 60;

  @IsEnum(LogLevel)
  LOG_LEVEL: LogLevel = LogLevel.INFO;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  SLOW_REQUEST_THRESHOLD_MS = 500;

  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  SWAGGER_ENABLED = false;

  @Type(() => Number)
  @IsInt()
  @Min(1000)
  SHUTDOWN_GRACE_MS = 10_000;
}

/**
 * Whether dev-only diagnostic routes may exist. This is the one place
 * outside ConfigService that reads the raw environment, and it lives
 * under src/config/ so the Phase 2 rule "process.env only in config"
 * still holds. The value is used when AppModule metadata is built,
 * which happens before ConfigService exists.
 */
export function diagnosticsEnabled(
  nodeEnv: string | undefined = process.env.NODE_ENV,
): boolean {
  return (
    nodeEnv === 'development' || nodeEnv === 'test' || nodeEnv === undefined
  );
}

function isRedisConnectionUrl(value: string): boolean {
  try {
    const url = new URL(value);

    return (
      (url.protocol === 'redis:' || url.protocol === 'rediss:') &&
      url.hostname.length > 0
    );
  } catch {
    return false;
  }
}

function isPostgresConnectionUrl(value: string): boolean {
  try {
    const url = new URL(value);

    return (
      (url.protocol === 'postgres:' || url.protocol === 'postgresql:') &&
      url.hostname.length > 0 &&
      url.pathname.length > 1
    );
  } catch {
    return false;
  }
}

export function validateEnvironment(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const validatedConfig = plainToInstance(EnvironmentVariables, config);

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
    whitelist: true,
  });

  const messages = errors.flatMap((error) =>
    Object.values(error.constraints ?? {}).map((message) => {
      const received = [
        'DATABASE_URL',
        'REDIS_URL',
        'QUEUE_REDIS_URL',
        'JWT_ACCESS_SECRET',
        'JWT_REFRESH_SECRET',
      ].includes(error.property)
        ? '[redacted]'
        : String(error.value);

      return `${error.property}: ${message} (received "${received}")`;
    }),
  );

  if (
    typeof validatedConfig.DATABASE_URL === 'string' &&
    validatedConfig.DATABASE_URL.length > 0 &&
    !isPostgresConnectionUrl(validatedConfig.DATABASE_URL)
  ) {
    messages.push(
      'DATABASE_URL: must be a valid PostgreSQL connection URL (for example, postgresql://user:password@localhost:5432/database)',
    );
  }

  if (
    typeof validatedConfig.REDIS_URL === 'string' &&
    validatedConfig.REDIS_URL.length > 0 &&
    !isRedisConnectionUrl(validatedConfig.REDIS_URL)
  ) {
    messages.push(
      'REDIS_URL: must be a valid Redis connection URL (for example, redis://localhost:6379)',
    );
  }

  if (
    typeof validatedConfig.QUEUE_REDIS_URL === 'string' &&
    validatedConfig.QUEUE_REDIS_URL.length > 0 &&
    !isRedisConnectionUrl(validatedConfig.QUEUE_REDIS_URL)
  ) {
    messages.push(
      'QUEUE_REDIS_URL: must be a valid Redis connection URL (for example, redis://localhost:6380)',
    );
  }

  if (
    Number.isInteger(validatedConfig.DEFAULT_PAGE_SIZE) &&
    Number.isInteger(validatedConfig.MAX_PAGE_SIZE) &&
    validatedConfig.DEFAULT_PAGE_SIZE > validatedConfig.MAX_PAGE_SIZE
  ) {
    messages.push(
      `DEFAULT_PAGE_SIZE: must not exceed MAX_PAGE_SIZE (${validatedConfig.DEFAULT_PAGE_SIZE} > ${validatedConfig.MAX_PAGE_SIZE})`,
    );
  }

  if (
    typeof validatedConfig.JWT_ACCESS_SECRET === 'string' &&
    typeof validatedConfig.JWT_REFRESH_SECRET === 'string'
  ) {
    const accessSecret = Buffer.from(validatedConfig.JWT_ACCESS_SECRET);
    const refreshSecret = Buffer.from(validatedConfig.JWT_REFRESH_SECRET);
    const secretsMatch =
      accessSecret.length === refreshSecret.length &&
      timingSafeEqual(accessSecret, refreshSecret);

    if (secretsMatch) {
      messages.push(
        'JWT_REFRESH_SECRET: must be different from JWT_ACCESS_SECRET',
      );
    }
  }

  if (messages.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n\n${messages
        .map((message) => `- ${message}`)
        .join('\n')}`,
    );
  }

  return validatedConfig;
}
