# Phase 7 implementation notes

This is an implementation record for the Phase 7 branch, not a sign-off declaration.

## Implemented in this branch

- Version-neutral /health/live and /health/ready endpoints outside the global /api prefix.
- Liveness is process-only. Readiness checks PostgreSQL and both Redis instances with bounded one-second checks.
- Health routes are public and excluded from throttling.
- A shutdown-state service makes readiness fail once Nest enters its before-shutdown lifecycle hook.
- Swagger document construction is shared between HTTP bootstrap and the OpenAPI generator.
- SWAGGER_ENABLED and SHUTDOWN_GRACE_MS are validated configuration options.
- A multi-stage production Dockerfile, non-root runtime, Node-native healthcheck and .dockerignore.
- A production-like Compose stack with PostgreSQL, separate cache and queue Redis instances, healthchecks and a one-off migration service.

## Limitations requiring follow-up

- The repository does not currently include @nestjs/terminus. Health checks are implemented directly against TypeORM and ioredis to avoid adding an unlocked dependency. Add Terminus only with a reproducible package-lock update.
- The shutdown-state hook is present, but existing BullMQ and Redis lifecycle providers still close in OnModuleDestroy. A complete ordered shutdown coordinator and in-flight HTTP drain drill remain incomplete. SHUTDOWN_GRACE_MS is validated but is not yet wired into a coordinated drain deadline.
- Existing Swagger decorators may not document every curriculum endpoint, response and error. Audit the generated specification against Appendix A.
- OpenAPI generation boots the actual Nest application graph and therefore requires a working PostgreSQL connection.
- No coverage threshold, full 12-scenario E2E suite, mutation evidence, or three-run reliability evidence is claimed by this change.

## Commands

- npm run openapi:generate
- docker compose -f docker-compose.prod-like.yml build
- docker compose -f docker-compose.prod-like.yml up -d postgres redis-cache redis-queue
- docker compose -f docker-compose.prod-like.yml --profile tools run --rm migrate
- docker compose -f docker-compose.prod-like.yml up -d app

Set strong, distinct JWT secrets and a PostgreSQL password before starting the Compose stack.

## Verification status

Code was written directly to the phase-7 branch. Automated tests, Docker builds, live health checks, OpenAPI drift checks, and shutdown drills have not been run in this environment. Do not treat this document as proof that Phase 7 acceptance criteria have passed.
