import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { ConfigService } from '@nestjs/config';
import { configureApp } from './app.setup.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
    // Buffer log lines until configureApp installs the pino logger,
    // so early bootstrap logs are structured too instead of falling
    // back to Nest's default console logger.
    bufferLogs: true,
  });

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
        'Registration, login, refresh, and logout are public. All other routes require a bearer access token; the tenant organization is taken from the verified token, never from a client-supplied header.',
        '',
        'All routes are prefixed with /api/v1.',
      ].join('\n'),
    )
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Short-lived HS256 access token.',
      },
      'access-token',
    )
    .addSecurityRequirements('access-token')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  // Public auth operations do not require the bearer credential.
  for (const path of [
    '/api/v1/auth/register',
    '/api/v1/auth/login',
    '/api/v1/auth/refresh',
    '/api/v1/auth/logout',
  ]) {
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
  process.exitCode = 1;
  throw error;
});
