<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Local PostgreSQL

The local database is defined in `compose.yaml`. Start it, then copy the
example environment file if you have not already done so:

```bash
$ docker compose up -d
$ cp .env.example .env
```

`DATABASE_URL` in `.env` must point at the running PostgreSQL instance. The
Compose defaults use `taskflow` for the user, password, and database name, and
publish the database on host port `5433` to avoid clashing with an existing
local PostgreSQL on `5432`.

Stop the database with `docker compose down`. The named volume keeps its data
between runs; use `docker compose down -v` only when you intentionally want to
delete it.

## Local Redis (Phase 6)

`compose.yaml` defines two separate Redis instances. They cannot share one
instance because a single Redis server has exactly one `maxmemory-policy`,
and the two workloads need opposite policies:

| Service       | Host port | `maxmemory-policy` | Purpose                                             | Persistence                          |
| ------------- | --------- | ------------------ | --------------------------------------------------- | ------------------------------------ |
| `redis-cache` | 6379      | `allkeys-lru`      | Cache data (disposable; rebuildable from PostgreSQL) | None — data loss is acceptable      |
| `redis-queue` | 6380      | `noeviction`       | Background job queues (BullMQ, later checkpoint)    | Append-only log on a named volume    |

- **Cache uses `allkeys-lru`**: under memory pressure Redis evicts the
  least-recently-used keys. That is safe for cache entries because they can
  always be recomputed from PostgreSQL.
- **Queue uses `noeviction`**: evicting a queued job would silently lose
  work the application promised to do. When memory is full, Redis rejects
  new writes with an error instead of dropping jobs, so the failure is
  visible and can be handled.
- Separate instances (rather than two logical databases on one instance)
  are what make different per-instance policies possible at all.

Start or stop them independently or together:

```bash
$ docker compose up -d redis-cache redis-queue
$ docker compose stop redis-cache redis-queue
$ docker compose down            # keeps the queue volume
$ docker compose down -v         # also deletes the queue volume (destructive)
```

`REDIS_URL` and `QUEUE_REDIS_URL` in `.env` must match the published host
ports (`redis://localhost:6379` and `redis://localhost:6380` locally). The
application connects lazily, so it can start before Redis is up; Redis being
unavailable never blocks unrelated request handling in this checkpoint.
Verify both instances with:

```bash
$ docker compose exec -T redis-cache redis-cli CONFIG GET maxmemory-policy   # allkeys-lru
$ docker compose exec -T redis-queue redis-cli CONFIG GET maxmemory-policy   # noeviction
```

### Project statistics cache (Phase 6 Checkpoint 2)

`GET /api/v1/projects/:projectId/stats` returns aggregate task counts per
status (`totalTasks`, `todo`, `inProgress`, `inReview`, `done`), computed
by a PostgreSQL `COUNT(*) FILTER (...)` aggregate — task rows are never
counted in application memory. Results are cached cache-aside in the cache
Redis instance under `project-stats:v1:{orgId}:{projectId}` for
`CACHE_TTL_SECONDS` (default 60, jittered up to +20% on write), and the
`X-Cache` response header reports `HIT`, `MISS`, or `BYPASS`. Project
ownership is verified in the database on every request before the cache is
consulted, so another organization's project returns 404 even when its
statistics are cached. Domain events (Phase 6 Checkpoint 4) invalidate the
entry on task/project mutations via `CacheInvalidationListener`, so counts
are dropped immediately on writes and rebuilt on the next read. Cache reads
fail open to PostgreSQL when Redis is unavailable, and concurrent misses
share one computation (single-flight). See `docs/phase6-checkpoint-2.md`,
`docs/phase6-checkpoint-3.md` and `docs/phase6-checkpoint-4.md`.

Notification jobs (Phase 6 Checkpoints 5–6): a BullMQ producer listens for
`task.assigned` domain events and enqueues `task-assigned` jobs (tenant-
scoped payload, `QUEUE_ATTEMPTS`/`QUEUE_BACKOFF_MS` retry policy) onto the
`notifications` queue in the queue Redis instance. A worker with its own
blocking Redis connection consumes them, resolves task/recipient through
org-scoped repositories, and delivers via a fake `EmailSender` behind an
abstraction (no real email). Delivery is idempotent via the PostgreSQL
`notification_logs` table. Enqueue/process failures are logged and never
fail the originating request. See `docs/phase6-checkpoint-5.md` and
`docs/phase6-checkpoint-6.md`.

Rate limiting (Phase 6 Checkpoint 7): the auth-route throttler uses shared
Redis storage on the cache instance (atomic Lua counters), so multiple
application instances share one allowance. Redis failure is fail-closed
for throttled routes only. See `docs/phase6-checkpoint-7.md` for the
repeatable multi-instance verification drill.

## Database migrations and seed data

Schema changes are committed as forward-only TypeORM migrations. The app never
calls `synchronize`; it expects migrations to have been applied first.

```bash
$ npm run db:migrate
$ npm run db:migration:show
$ npm run db:seed
```

Primary keys are generated by PostgreSQL through `gen_random_uuid()`. That
function is built into PostgreSQL 13+ (Compose uses PostgreSQL 17), so the
schema does not require the `uuid-ossp` or `pgcrypto` extension. TypeORM is
configured with `installExtensions: false` so connecting or booting the
application cannot create database extensions implicitly.

Task priority ordering is stored as an integer rank derived from the fixed
domain order `LOW < MEDIUM < HIGH < URGENT`, with an unset priority ranking
first. The due-date index supports `ASC NULLS FIRST`, matching the in-memory
repository's null handling. The PostgreSQL task repository orders by
`priority_rank` with explicit null ordering for due dates rather than relying on
lexical `priority` ordering.

The API binds `ProjectsRepository` and `TasksRepository` to their PostgreSQL
implementations (`projects.repository.postgres.ts` and
`tasks.repository.postgres.ts`). The in-memory implementations remain in use by
fast unit and E2E tests, which replace the repository providers rather than
touching a database.

`db:migrate` builds the project and applies pending migrations using
`DATABASE_URL`. `db:migration:show` reports migration status without changing
the database. `db:seed` inserts fixed sample organizations, users, projects,
and tasks; running it again restores the same rows because inserts use
`ON CONFLICT ... DO UPDATE`.

There is intentionally no `down` script: to change the schema, add a new
forward migration instead of reversing an applied one.

Database integration tests are opt-in because they run real DDL, boot the real
repositories, and truncate tables. Point `DATABASE_TEST_URL` at a separate test
database before running them:

```powershell
$env:DATABASE_TEST_URL = 'postgresql://taskflow:taskflow@localhost:5433/taskflow_test'
npm test -- --no-file-parallelism
npm run test:e2e -- --no-file-parallelism
```

The destructive suites are `test/schema.integration.spec.ts`,
`test/projects.repository.integration.spec.ts`,
`test/tasks.repository.integration.spec.ts`, and
`test/postgres-api.e2e-spec.ts` (an HTTP-level regression run against
PostgreSQL). Run them with `--no-file-parallelism` because they share one
database and truncate its tables.

Each suite refuses to run unless the database name contains a standalone `test`
segment (for example `taskflow_test`) and the URL is not the same database as
`DATABASE_URL`. This guard is intentionally strict because the suites truncate
their tables. To reset a local test database after changing an uncommitted
migration, drop and recreate its schema:

```powershell
docker compose exec -T postgres psql -U taskflow -d taskflow_test -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
```

## Interactive API documentation

Start the API after installing dependencies, starting PostgreSQL and Redis (Redis is optional at boot — clients connect lazily), and applying migrations:

```bash
npm run start:dev
```

Open [http://localhost:3000/docs](http://localhost:3000/docs). Swagger UI includes every project and task endpoint.

Before trying a request:

1. Click **Authorize** at the top of Swagger UI.
2. Enter your organization UUID in the `X-Org-Id` field and authorize. This header is currently the API's tenant context; it is not user authentication.
3. Expand an endpoint, click **Try it out**, fill in its path/query parameters or JSON body, and click **Execute**.
4. For paginated project/task lists, adjust `page` and `limit`. For CSV filters such as `status`, separate values with commas. For sorting, prefix a field with `-` for descending order (for example, `-createdAt`).
5. For the task feed, copy `meta.nextCursor` from a response into the next request's `cursor` query parameter. Stop when `meta.hasMore` is false.
6. Use the returned IDs when testing follow-up operations such as get, update, and delete.

The Swagger authorization value is retained by the browser between page refreshes. Use **Logout** in the Authorize dialog when finished, especially on a shared computer.

To get sample organization, project, and task records, apply migrations and run the deterministic seed:

```bash
npm run db:migrate
npm run db:seed
```

The seed creates 5 organizations, 20 projects, and 100,000 tasks. Find an organization UUID for the header with:

```sql
SELECT id, name FROM organizations ORDER BY name;
```

Then find its projects with:

```sql
SELECT id, key, name FROM projects WHERE organization_id = '<organization-uuid>';
```

Use the resulting IDs in Swagger. The seed is designed to upsert stable records; it is a large dataset and is not required just to start the API.

The OpenAPI JSON document is available at [http://localhost:3000/docs-json](http://localhost:3000/docs-json).

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

To add it to this project, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It installs `@nestjs/observe`, wires it into `AppModule` and `main.ts`, and writes the app key and secret into `.env`, which every `nest start` script (`start`, `start:dev`, `start:debug`) then loads. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

Or do it by hand:

```bash
$ npm install @nestjs/observe
```

Then follow the [setup guide](https://docs.nestjs.com/observability/sdk) - it takes a single import and an app key.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
