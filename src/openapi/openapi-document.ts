import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { INestApplication } from '@nestjs/common';

export function createOpenApiDocument(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('TaskFlow API')
    .setDescription(
      [
        'Interactive API documentation for TaskFlow.',
        '',
        'Registration, login, refresh, and logout are public. All other routes require a bearer access token; the tenant organization is taken from the verified token, never from a client-supplied header.',
        '',
        'All API routes are prefixed with /api/v1. Health endpoints are version-neutral.',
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
  for (const path of [
    '/api/v1/auth/register',
    '/api/v1/auth/login',
    '/api/v1/auth/refresh',
    '/api/v1/auth/logout',
  ]) {
    const operation = document.paths[path]?.post;
    if (operation) delete operation.security;
  }
  return document;
}
