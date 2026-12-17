# Phase 4 — Checkpoint 5: RBAC and resource ownership

Implemented on `phase4/checkpoint-5-rbac-ownership`. Status: **implemented and
tested**. The checkpoint is not yet demonstrated or signed off; those require
the curriculum acceptance evidence and viva.

## Architecture

Request flow:

```
Request → JwtAuthGuard → RolesGuard → Pipes → Controller → Service
        → Ownership policy (tasks only) / Repository → Response
```

Both guards are registered globally through `APP_GUARD` in `AuthModule`, in
that exact order. Order matters because guards run in registration order:
`JwtAuthGuard` verifies the HS256 access token (algorithm, signature,
issuer, audience, expiry) and attaches the claims to `request.user`;
`RolesGuard` then reads the verified role. Reversing them would make the
roles guard run before any identity exists.

### `@Roles()` and `SetMetadata`

`@Roles(...roles)` (`src/auth/roles.decorator.ts`) is only metadata: it calls
`SetMetadata(ROLES_KEY, roles)`, which attaches the role list to the handler
or controller class. It contains no authorization logic.

### `RolesGuard` and `Reflector.getAllAndOverride`

`RolesGuard` (`src/auth/roles.guard.ts`) uses `Reflector.getAllAndOverride`
for both `@Public()` and `@Roles()`, passing `[context.getHandler(),
context.getClass()]`. "Override" means the first target that defines the
metadata wins, so handler-level `@Roles` replaces controller-level `@Roles`
instead of merging with it. `getAllAndMerge` would combine both levels and
could silently widen a restriction; a plain `get` on one target would miss
the other level entirely.

Behavior: public routes always pass; routes without role metadata pass for
any authenticated user (authentication itself is the JWT guard's job, which
runs first); a restricted route with no authenticated user is rejected as
unauthenticated; a role not in the list is HTTP 403.

### Where identity comes from

Tenant identity is now exclusively the verified token: `org` claim for the
organization, `sub` for the user, `role` for authorization. Project and task
controllers take `@CurrentUser()` and pass `user.org` (plus `user.sub` for
creator attribution and `{ id, role }` as the actor for ownership checks) to
the services. `@OrgId()` and the `X-Org-Id` header are gone from these
routes; a forged header cannot change the tenant. Repository operations
remain organization-scoped exactly as before.

### Roles vs ownership

- **Route-level roles** (`@Roles`) answer "may this role call this endpoint
  at all?" and are enforced by `RolesGuard` before pipes run.
- **Ownership** answers "may this user touch this specific task?" and is
  enforced inside `TasksService` after an organization-scoped lookup, using
  the pure policies `canModifyTask` / `canDeleteTask`
  (`src/tasks/tasks.policy.ts`, no DB, no Nest, no HTTP).

The RBAC matrix (project create/update and bulk-create are ADMIN/MANAGER,
project delete is ADMIN-only, reads and single-task creation are open to all
roles) is expressed once with `@Roles`; task update/delete use the policies.
A MEMBER also cannot change `assigneeId` on update, even on their own task.

### 401 / 403 / 404 in this application

| Case                                        | Result |
| ------------------------------------------- | ------ |
| Missing / malformed / expired access token  | 401 with `WWW-Authenticate: Bearer` |
| Valid token, insufficient role              | 403 |
| Same-tenant task, insufficient ownership    | 403 |
| Resource in another organization            | 404 (existence is not revealed) |
| Resource does not exist                     | 404 |

Because the repository lookup is organization-scoped, a cross-tenant ID
looks exactly like a missing ID, so the service returns 404 before any
ownership policy runs. That is the BOLA/IDOR protection: guessing another
tenant's UUID yields the same answer as guessing a random UUID.

Guard-before-pipe precedence: invalid body with no token → 401; invalid body
as MEMBER on a restricted route → 403; invalid body as MANAGER → 400 (only
then does DTO validation run). Covered in
`test/phase4-rbac.e2e-spec.ts`.

## Database change

Migration `1797417000000-TaskCreatorAttribution` (forward-only, registered
in the CLI DataSource, the schema-integration DataSource, and the repository
test DataSource):

- adds nullable `tasks.created_by_id`;
- adds `tasks_created_by_id_fk`: a composite foreign key from
  `(organization_id, created_by_id)` to `(organization_id, id)` in `users`,
  with `ON DELETE SET NULL (created_by_id)`. This requires the creator to be
  in the task's organization while deleting a creator nulls only
  `created_by_id` — never `organization_id` — and never deletes the task;
- existing rows keep `created_by_id = NULL`;
- no index: no query filters by creator, so none is justified yet.

`Task.createdById` (`string | null`) is carried through the domain type, both
repository implementations, and the entity. It is excluded from
`TaskPatch` and from the response DTO/mapper, so clients cannot set it
(the global whitelist pipe rejects a spoofed `createdById` in the body with
400) and it is not exposed in responses. The service always writes the
verified `sub` on create and bulk-create.

## Tests and verification

- `src/auth/roles.guard.spec.ts` — public, no metadata, allowed/disallowed
  role, handler-overrides-controller, missing user.
- `src/tasks/tasks.policy.spec.ts` — table-driven update/delete policy matrix
  including null-creator cases.
- `src/tasks/tasks.service.spec.ts` additions — cross-tenant 404,
  same-tenant 403, MEMBER assignee-change ban, creator attribution and spoof
  resistance.
- `src/tasks/tasks.controller.spec.ts` and
  `src/projects/projects.controller.spec.ts` — controllers forward the
  verified identity.
- `test/phase4-rbac.e2e-spec.ts` — full matrix over HTTP, precedence,
  tenant isolation, forged-header, ownership including a legacy
  null-creator task seeded through the repository.
- `test/schema.integration.spec.ts` additions — FK definition, legacy null
  creators preserved, creator deletion nulls only `created_by_id`.
- Existing unit/e2e suites updated from `X-Org-Id` headers to per-organization
  bearer tokens (`test/test-app.ts` `issueTestAuthorization`).

Verification completed during `/test`:

- `npm run format:check`: passed.
- `npm run lint`: passed.
- `npm run type-check`: passed.
- `npm run build`: passed.
- PostgreSQL-enabled `npm test -- --no-file-parallelism`: passed, 38 files
  and 326 tests.
- PostgreSQL-enabled `npm run test:e2e -- --no-file-parallelism`: passed, 7
  files and 45 tests.
- `git diff --check`: passed.

## Manual HTTP examples

```http
### Register (public) — use the returned access token below
POST /api/v1/auth/register
Content-Type: application/json

{ "organizationName": "Acme", "name": "Ada Admin",
  "email": "ada@acme.example", "password": "a-long-secure-passphrase" }

### Create a project (ADMIN/MANAGER only)
POST /api/v1/projects
Authorization: Bearer {{accessToken}}
Content-Type: application/json

{ "key": "CORE", "name": "Core" }

### Create a task (any role; createdById is set from the token)
POST /api/v1/projects/{{projectId}}/tasks
Authorization: Bearer {{accessToken}}
Content-Type: application/json

{ "title": "First task" }
```

## Known limitations / outstanding evidence

- The PostgreSQL suites (schema integration, `postgres-api` e2e) are opt-in
  via `DATABASE_TEST_URL`; they ran successfully against the local
  `taskflow_test` database, including the new migration.
- JWT verification remains stateless. The PostgreSQL task repository rejects
  a deleted, inactive, or cross-tenant creator with 401 before insertion,
  avoiding an opaque foreign-key 500. Other protected operations retain the
  existing JWT-only verification until the later user-management checkpoint
  adds centralized active-user lookup.
- `RolesGuard` rejects a missing identity even without role metadata as
  defense in depth; `JwtAuthGuard` remains responsible for normal
  authentication and the Bearer challenge.
- Scope deliberately excludes later Phase 4 work: user-management endpoints,
  last-admin protection, rate limiting, and the lifecycle probe.
