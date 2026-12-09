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
        'Click Authorize and provide the X-Org-Id UUID before trying endpoints.',
        'The organization header is currently used as the tenant context; it is not authentication.',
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
