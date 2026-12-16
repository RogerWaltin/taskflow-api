import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { ConfigService } from '@nestjs/config';
import { configureApp } from './app.setup.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: false });

  app.enableShutdownHooks();
  configureApp(app);

  const configService = app.get(ConfigService);
  const port = configService.getOrThrow<number>('PORT');

  const config = new DocumentBuilder()
    .setTitle('TaskFlow API')
    .setDescription(
      [
        'Interactive API documentation for TaskFlow.',
        '',
        'Registration and login are public. Existing project and task routes still use X-Org-Id as a temporary tenant-context stand-in; it is not authentication.',
        '',
        'All routes are prefixed with /api/v1.',
      ].join('\n'),
    )
    .setVersion('1.0')
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'X-Org-Id',
        description: 'Organization UUID (UUIDv4).',
      },
      'X-Org-Id',
    )
    .addSecurityRequirements('X-Org-Id')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  // The legacy API-key requirement is global for existing project/task routes,
  // but registration and login are intentionally public.
  for (const path of ['/api/v1/auth/register', '/api/v1/auth/login']) {
    const operation = document.paths[path]?.post;
    if (operation) delete operation.security;
  }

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

  await app.listen(port);
}

bootstrap().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
