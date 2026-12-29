import { NestFactory } from '@nestjs/core';
import { Logger as NestPinoLogger } from 'nestjs-pino';

import { AppModule } from './app.module.js';

/**
 * Independent BullMQ worker process entrypoint (`npm run start:worker`
 * after `npm run build`).
 *
 * Boots the same module graph as the HTTP API but as a Nest
 * application *context* — no HTTP listener is started. The worker
 * (own blocking Redis connection, graceful close via shutdown
 * hooks) consumes the notifications queue; the producer listener
 * in the same graph stays inert because no HTTP requests (hence no
 * domain events) originate in this process. Deployments may run
 * API and worker together (default, `src/main.ts`) or split them
 * with this entrypoint; both produce/consume the same queue.
 */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    bufferLogs: true,
  });
  app.enableShutdownHooks();
  app.useLogger(app.get(NestPinoLogger));
}

bootstrap().catch((error: unknown) => {
  process.exitCode = 1;
  throw error;
});
