# Phase 5 — Observability and Error Handling

How logging, request correlation, and error responses work after Phase 5,
and how to verify each acceptance criterion.

## Architecture at a glance

```
HTTP request
  -> requestIdMiddleware (app.setup.ts)     resolve/validate X-Request-Id,
                                            run rest-of-request in AsyncLocalStorage
  -> pino-http (nestjs-pino)                structured JSON completion log,
                                            reqId binding, redaction
  -> guards (JwtAuthGuard, RolesGuard)      verified identity -> ALS store +
                                            PinoLogger.assign({userId, orgId})
  -> interceptors                           LoggingInterceptor (debug start/end),
                                            TimingInterceptor (Server-Timing,
                                            slow-request warn)
  -> pipe (ValidationPipe)                  DTO validation -> details[]
  -> handler -> service -> repository
  -> on throw: GlobalExceptionFilter        Error Envelope v2, log once

Body-parser errors occur before Nest routing, so an Express error
middleware in configureApp() renders them with the same mapper the
filter uses (src/common/errors/global-exception.filter.ts).
```

Components:

- `src/common/observability/pino.config.ts` — `LoggerModule.forRootAsync`
  factory: level from `LOG_LEVEL`, `customLogLevel` (5xx error / 4xx warn /
  else info), redaction paths, `genReqId` sharing `resolveRequestId`,
  path-only `req` serializer (no query string), `pino-pretty` transport
  only when `NODE_ENV=development`.
- `src/common/observability/request-id.middleware.ts` — inbound ids are
  accepted only if they match `^[A-Za-z0-9._-]{8,64}$`; anything else
  (missing, repeated/array, whitespace, control characters, >64 chars)
  is replaced with a UUID v4. Sets the response header immediately, so
  401/404/429/500 responses carry it too.
- `src/common/observability/request-context.ts` — one `AsyncLocalStorage`
  store `{ requestId, userId?, orgId? }` per request. `JwtAuthGuard`
  populates `userId`/`orgId` from the verified token claims only —
  never from client headers or bodies. Services read `reqId` from here
  for structured logs; ids are never passed as service parameters (C5.7).
- `src/common/errors/app.exception.ts` — `AppException` base (status,
  catalog code, message, optional details) plus subclasses. Services,
  guards, and pipes throw these (C5.6), never raw Nest exceptions.
- `src/common/errors/global-exception.filter.ts` — `@Catch()` filter
  registered via `APP_FILTER` (C5.8). Mapping order: `AppException` ->
  own fields; TypeORM/pg errors (`23505` -> 409 CONFLICT with public
  field names from an internal allowlist, `23503` -> 409,
  `EntityNotFoundError` -> 404); body-parser plain objects
  (prototype-sensitive reviver rejections -> 400 VALIDATION_FAILED,
  checked before `entity.parse.failed` -> 400 MALFORMED_JSON because
  body-parser wraps the reviver error under that type,
  `entity.too.large` -> 413 PAYLOAD_TOO_LARGE,
  `charset.unsupported` -> 415 UNSUPPORTED_MEDIA_TYPE with a fixed
  message that never echoes the supplied charset); other
  `HttpException`s via a status->code
  fallback table; anything else (including non-Error throws) -> 500
  INTERNAL_ERROR with the exact message `An unexpected error occurred`.
  Unexpected errors are logged once here (C5.2); their message/stack
  never reach the client (C5.4). If headers were already sent it logs
  and writes nothing; the filter itself never throws. Headers set by
  guards/throttler (`WWW-Authenticate`, `Retry-After`) are preserved.
- `src/common/interceptors/timing.interceptor.ts` — monotonic clock,
  `Server-Timing: total;dur=<ms>` on success *and* error paths
  (`finalize` runs as the error travels back through before the filter
  writes), warn log `slow request` with handler + `durationMs` above
  `SLOW_REQUEST_THRESHOLD_MS`. Payload untouched. Because guards run
  *before* interceptors, a fallback middleware registered in
  `configureApp` stamps the header (via a one-time `writeHead` wrap)
  and the slow-request warning for guard/throttler rejections
  (401/403/429); when the interceptor ran it marks `res.locals` and
  the fallback defers to it, so headers/logs are never duplicated.
- `src/common/interceptors/logging.interceptor.ts` — debug start/end
  lines with handler and duration. Never logs bodies; never logs
  errors (the filter owns that).
- `src/diagnostics/` — dev/test-only routes (`/diagnostics/error`,
  `/diagnostics/non-error`, `/diagnostics/slow`). `AppModule` imports
  the module only when `diagnosticsEnabled()` (in `src/config/`, the
  one sanctioned raw `NODE_ENV` read), so in production the routes do
  not exist (C5.10).

### Decisions worth knowing (viva material)

- **Prisma -> TypeORM adaptation.** The curriculum's filter examples use
  Prisma codes (P2002/P2003/P2025). This repo uses TypeORM + pg, so the
  equivalents are SQLSTATEs `23505`/`23503` and `EntityNotFoundError`.
  Unique-violation fields come from an internal constraint->public-field
  allowlist, so the client sees `key`/`email` but never the constraint
  name, tenant column, or pg `detail`.
- **Phase 3 try/catch removal (C5.5).** In this codebase the old mapping
  lived in `AuthService` and `UsersService` (email), not in a repository.
  Both are deleted; the filter owns persistence-error mapping. Duplicate
  project key behavior is unchanged (409), verified against PostgreSQL.
- **Validation status.** Phase 2 returned 422 for nested DTO errors;
  Error Envelope v2 retires that: all validation failures are
  400 `VALIDATION_FAILED` with `details[{field, errors}]`, nested fields
  dotted (`tasks.1.title`).
- **`timeout()` deliberately unused.** RxJS `timeout()` only
  unsubscribes the observable — it does not cancel handler/service/DB
  work, which keeps running and can still commit side effects while the
  client already got an error. Adding it to production interceptors
  would fake a guarantee. `tap`/`finalize` are used where they are the
  correct tool; V5.5 is the place to explain this.
- **`SERVICE_UNAVAILABLE` (503)** is catalogued and in the fallback
  table but has no throw site yet — no current path represents a
  required dependency being down at request time. Inventing one was
  rejected.
- **Assignee rule (422).** `TasksService` checks the assignee belongs to
  the caller's org inside the same transaction as the write (bulk:
  per-item dotted field). A residual FK race still maps to 409 in the
  filter.

## Error Envelope v2

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Request validation failed",
    "status": 400,
    "requestId": "9d3c6b0e-5a1f-4c1e-8f7e-2b7d3c1a9e10",
    "timestamp": "2026-12-22T09:30:12.481Z",
    "path": "/api/v1/projects",
    "details": [{ "field": "key", "errors": ["key must match ..."] }]
  }
}
```

`details` appears only when useful (validation, conflicts). Codes are
stable and never reused: VALIDATION_FAILED, MALFORMED_JSON,
UNSUPPORTED_MEDIA_TYPE (415, added for charset.unsupported),
UNAUTHENTICATED, FORBIDDEN, NOT_FOUND, CONFLICT, PROJECT_ARCHIVED,
LAST_ADMIN, PAYLOAD_TOO_LARGE, INVALID_STATUS_TRANSITION,
ASSIGNEE_NOT_IN_ORGANIZATION, RATE_LIMITED, INTERNAL_ERROR,
SERVICE_UNAVAILABLE.

Success-response contracts are unchanged.

## Logging rules

- One JSON object per line on stdout; pretty-printing only in
  development (`pino-pretty`, dev dependency).
- Every request completion log carries `reqId`, method, path (no query
  string), `statusCode`, `responseTime`; after authentication also
  `userId`/`orgId`. Levels: 5xx error, 4xx warn, otherwise info.
- Redacted in the logger: `authorization`/`cookie` headers, `set-cookie`
  response header, and `password`/`refreshToken`/`accessToken` body
  fields. Still never log passwords, tokens, hashes, full bodies, or
  personal data at info level — use ids (C5.9).
- Services log structured fields, e.g.
  `logger.info({ reqId, projectId, taskNumber }, 'task created')`.
- No `console.*` anywhere in `src/` (G4/C5.1); no empty catch blocks
  (C5.3) — `unknown` is narrowed.

## Environment

| Variable | Rule | Default |
| --- | --- | --- |
| `LOG_LEVEL` | fatal, error, warn, info, debug, trace, silent | `info` |
| `SLOW_REQUEST_THRESHOLD_MS` | integer >= 1 | `500` |

Both are validated in `src/config/env.validation.ts` (fail-fast at
boot) and documented in `.env.example`.

## Rollout plan for the error-shape change (AC5.8)

Error Envelope v2 is a breaking change: any client that reads
`statusCode`, `message` (string or string array), or `error` from the
old Nest-default body — including our own Phase 4 clients that matched
byte-identical login-failure bodies, admin tooling, and any mobile or
third-party API consumers — will break on upgrade because the fields
moved under `error.*`, `statusCode` became `status`, codes are new
machine-readable strings, and validation now returns 400 with
`details[]` instead of sometimes 422 with a message array. To ship
safely: announce the change with a migration guide mapping each old
field to its envelope equivalent, bump the API contract version in the
changelog (or cut a `/v2` surface if external consumers cannot move),
deploy server-first while clients are updated behind a feature flag or
dual-read shim that tolerates both shapes, and only remove the old
shape once telemetry shows no remaining consumers of it.

## How to verify

- Automated: `npm test`, `npm run test:e2e` (includes
  `test/phase5-observability.e2e-spec.ts`), plus the Postgres-gated
  suites with `DATABASE_TEST_URL` set.
- AC5.1 correlation: run the first three requests in
  `docs/http/phase5.http` with the same `X-Request-Id`, then grep the
  server logs for that id — completion, service event, and error lines
  share it; header, body `requestId`, and log `reqId` agree.
- AC5.2 redaction: send login/refresh with distinctive sentinel
  password/token strings, then search all log output for them (zero
  hits expected).
- AC5.3 production JSON: boot with `NODE_ENV=production` and pipe
  stdout through `jq -c .` — every line must parse.
- AC5.4 contract: `docs/http/phase5.http` has one executable request
  per catalog row and §5.3 edge case (413 via the documented
  PowerShell drill; 503 is catalogued with no throw site, see above).
- AC5.5 persistence: against PostgreSQL, creating a duplicate project
  key returns 409 CONFLICT with `details[0].field === 'key'`.
- AC5.6 timing: `Server-Timing` on success and error responses;
  `/diagnostics/slow` produces the `slow request` warning.
- AC5.7: `grep -rn "console\." src` is empty; lint passes.
- C5.10: with `NODE_ENV=production`, `/api/v1/diagnostics/*` returns
  the 404 envelope (routes absent).

Phase 5 sign-off still requires the viva; nothing here marks it signed
off.
