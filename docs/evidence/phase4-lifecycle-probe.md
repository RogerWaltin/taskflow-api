# Phase 4 lifecycle probe — captured evidence

Temporary probe implementing the curriculum's required order, run locally
before Checkpoint 6. The probe code was deleted after capture; only this
evidence remains (see "Removal" below).

## Probe design

An isolated module (`ProbeModule`, temporary, never merged into `AppModule`)
with one controller at `GET /api/v1/probe/ok` and `GET /api/v1/probe/boom`:

- `ProbeMiddleware` — module-bound middleware logging `PROBE middleware`
- `ProbeGuard` — route/controller guard logging `PROBE guard`
- `ProbeInterceptor` — logs `PROBE interceptor:before`, then
  `PROBE interceptor:after` via RxJS `tap()` on success
- `ProbePipe` — parameter pipe on `?value=` logging `PROBE pipe`
- Handler — logs `PROBE handler`; the `boom` route then throws
- `ProbeFilter` — controller-bound `@Catch(Error)` filter logging
  `PROBE filter` and responding 500 `{ "probeFilter": true }`

The application under test was built with the shared `configureApp(app)`
(prefix, URI versioning, global `ValidationPipe`), exactly like production
and the other e2e suites. Commands (actual run):

```text
npm run test:e2e -- --disable-console-intercept test/lifecycle-probe.e2e-spec.ts
```

(`--disable-console-intercept` was needed so Vitest printed the probe's
`console.log` lines instead of swallowing them.)

## Actual captured output

Request 1 — `GET /api/v1/probe/ok?value=hello` (HTTP 200):

```text
PROBE middleware
PROBE guard
PROBE interceptor:before
PROBE pipe
PROBE handler
PROBE interceptor:after
```

Request 2 — `GET /api/v1/probe/boom?value=hello` (HTTP 500 from the filter):

```text
PROBE middleware
PROBE guard
PROBE interceptor:before
PROBE pipe
PROBE handler
PROBE filter
```

Both probe tests passed (200 with `{ "value": "hello" }`, and 500 with
`{ "probeFilter": true }`).

## Line-by-line explanation

| Line | Component | Position in the pipeline |
| --- | --- | --- |
| `PROBE middleware` | Module-bound middleware | Runs first, before guards |
| `PROBE guard` | Controller guard | After middleware, before pipes |
| `PROBE interceptor:before` | Interceptor, pre-handler | After guards, before pipes |
| `PROBE pipe` | Parameter pipe (`?value=`) | After interceptors, before handler |
| `PROBE handler` | Controller handler | Business entry point |
| `PROBE interceptor:after` | Interceptor, post-handler (`tap`) | Success only, reverse order |
| `PROBE filter` | Exception filter (`@Catch(Error)`) | Only when the handler throws |

Notable observations:

- Middleware runs before the guard, so even a request a guard would reject
  passes through middleware first.
- The guard runs before the pipe, which is why an invalid body with no
  token returns 401, not 400 (curriculum §4.3 precedence table).
- On the throwing route there is **no** `PROBE interceptor:after`: `tap()`
  only observes successful emissions; the error travels to the exception
  filter instead. That is the expected RxJS semantics, and it matches the
  curriculum order (filters after interceptors, only on exception).
- The global `ValidationPipe` from `configureApp` also ran (global pipes
  sit outside the parameter pipe), but it does not log, so it does not
  appear above.

## Verdict

The captured sequence matches curriculum §4.2 exactly for a single
middleware → guard → interceptor → pipe → handler → interceptor → filter
chain.

## Removal

After capture, the following were deleted and verified absent from the
repository (`src/lifecycle-probe/`, `test/lifecycle-probe.e2e-spec.ts`,
and every `PROBE`/`Probe` reference):

- `probe.middleware.ts`, `probe.guard.ts`, `probe.interceptor.ts`,
  `probe.pipe.ts`, `probe.filter.ts`, `probe.controller.ts`,
  `probe.module.ts`
- The temporary e2e spec that booted the probe

No permanent `console.*` or probe registration remains in production code.
