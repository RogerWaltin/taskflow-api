import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule } from '@nestjs/swagger';

import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { createOpenApiDocument } from './openapi/openapi-document.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
    bufferLogs: true,
  });

  app.enableShutdownHooks();
  configureApp(app);

  const configService = app.get(ConfigService);
  const port = configService.getOrThrow<number>('PORT');
  const nodeEnv = configService.getOrThrow<string>('NODE_ENV');
  const swaggerEnabled =
    nodeEnv !== 'production' ||
    configService.getOrThrow<boolean>('SWAGGER_ENABLED');

  if (swaggerEnabled) {
    const document = createOpenApiDocument(app);
    SwaggerModule.setup('docs', app, document, {
      swaggerOptions: {
        persistAuthorization: true,
        displayRequestDuration: true,
        filter: true,
        showCommonExtensions: true,
        docExpansion: 'list',
      },
      customSiteTitle: 'TaskFlow API Docs',
    });
  }

  await app.listen(port);
}

bootstrap().catch((error: unknown) => {
  process.exitCode = 1;
  throw error;
});
