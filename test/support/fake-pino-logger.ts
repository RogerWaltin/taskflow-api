import type { PinoLogger } from 'nestjs-pino';
import { vi } from 'vitest';

/** Minimal PinoLogger stand-in for manually constructed services. */
export function createFakePinoLogger() {
  return {
    trace: vi.fn(),
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    fatal: vi.fn(),
    setContext: vi.fn(),
    assign: vi.fn(),
    runInContext: vi.fn((fn: () => unknown) => fn()),
  };
}

export function asPinoLogger(
  logger: ReturnType<typeof createFakePinoLogger>,
): PinoLogger {
  return logger as unknown as PinoLogger;
}
