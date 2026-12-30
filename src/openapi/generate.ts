import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import { AppModule } from '../app.module.js';
import { configureApp } from '../app.setup.js';
import { createOpenApiDocument } from './openapi-document.js';

async function generate(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
    bufferLogs: true,
  });
  try {
    configureApp(app);
    await app.init();
    const document = createOpenApiDocument(app);
    SwaggerModule.setup('docs', app, document);
    await writeFile(
      resolve(process.cwd(), 'openapi.json'),
      JSON.stringify(document, null, 2) + '\n',
      'utf8',
    );
  } finally {
    await app.close();
  }
}

generate().catch((error: unknown) => {
  process.stderr.write(
    'OpenAPI generation failed: ' +
      (error instanceof Error ? error.message : 'unknown error') +
      '\n',
  );
  process.exitCode = 1;
});
