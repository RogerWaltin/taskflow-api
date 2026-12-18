import { timingSafeEqual } from 'node:crypto';
import { plainToInstance, Type } from 'class-transformer';
import {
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

class EnvironmentVariables {
  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.DEVELOPMENT;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL: string;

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
