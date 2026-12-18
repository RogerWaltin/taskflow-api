# Phase 4 viva study guide

Study material for the Phase 4 viva questions (curriculum §4.6). Question
wording, numbering, and ★ markers are preserved exactly from the
curriculum. Each entry explains the concept, points at where it lives in
this codebase, and names the trade-off you should be ready to defend.
This is a study guide, not a record that the viva has been passed.

Starred questions (★) must score at least 2 to pass: explain the concept
**and** point to the exact code/behaviour, ideally naming a trade-off.

---

## V4.1 ★ Authentication versus authorization: where does each happen in your code? Why a global guard with an opt-out `@Public()` instead of opt-in `@UseGuards`, and why a guard rather than middleware or an interceptor?

**Concept.** Authentication = proving who you are. Authorization = deciding
what that identity may do. They are separate layers: authentication answers
"is this a valid token from us?", authorization answers "may this role,
in this tenant, touch this resource?".

**In this code.**

- Authentication: `JwtAuthGuard` (`src/auth/jwt-auth.guard.ts`), registered
  globally via `APP_GUARD` in `src/auth/auth.module.ts`. It verifies the
  HS256 signature and claims via `AccessTokenService.verify`
  (`src/auth/access-token.service.ts`) and attaches verified claims to
  `request.user`.
- Role authorization: `RolesGuard` (`src/auth/roles.guard.ts`), the second
  global guard. It only reads `@Roles()` metadata and the already-verified
  `request.user.role`.
- Resource authorization: ownership policies in `src/tasks/tasks.policy.ts`
  (`canModifyTask`, `canDeleteTask`), called by `TasksService` after the
  tenant-scoped lookup. Role checks deliberately live in guards (C4.3);
  ownership needs the loaded resource, so it cannot live in a guard.

**Why global guard + `@Public()` opt-out.** Secure by default (C4.1): a
new route is protected unless a developer explicitly marks it public.
With opt-in `@UseGuards`, forgetting the decorator on a new endpoint
silently makes it public — the failure mode is invisible. With the
global guard, forgetting `@Public()` fails closed (401), which is loud
and safe. You can defend this with the list of public routes in
`src/auth/auth.controller.ts`: register, login, refresh, logout — all
explicit.

**Why a guard, not middleware/interceptor.** Guards run after middleware
but before pipes and interceptors, and Nest can short-circuit with 401/403
before any handler or validation work happens. Middleware is for
cross-cutting request/Response concerns that must run even for rejected
requests (routing, body parsing); interceptors wrap the handler and are
for timing/logging/transformation around it. Auth decisions must happen
before pipes so that `401 beats 400` precedence holds (V4.2).

**Trade-off.** Global guards mean every route pays the metadata lookup,
and `@Public()` mistakes fail open if misapplied — which is why the guard
reads metadata with `getAllAndOverride` and tests cover public vs
protected routes explicitly (`src/auth/jwt-auth.guard.spec.ts`).

## V4.2 ★ State the lifecycle order from memory and show your probe logs. Why does 401 beat 400, and why does that matter for information leakage?

**Concept.** The NestJS request lifecycle, in order:

```text
Request
  -> Middleware (global, then module-bound)
  -> Guards (global -> controller -> route)
  -> Interceptors, before (global -> controller -> route)
  -> Pipes (global -> controller -> route -> parameter)
  -> Handler -> Service -> Repository
  -> Interceptors, after (route -> controller -> global)
  -> Exception filters (route -> controller -> global, only on exception)
Response
```

**Evidence.** `docs/evidence/phase4-lifecycle-probe.md` contains the
actual captured output of a temporary five-component probe:

```text
PROBE middleware -> guard -> interceptor:before -> pipe -> handler
  -> interceptor:after        (success route)
PROBE middleware -> guard -> interceptor:before -> pipe -> handler
  -> filter                   (throwing route; no interceptor:after)
```

The probe is deleted; the evidence document explains that the missing
`interceptor:after` on the error route is RxJS `tap()` semantics — `tap`
only observes successful emissions, the error goes to the filter.

**Why 401 beats 400.** Guards run before pipes. `POST /projects` with an
invalid body and no token returns 401 (guard rejects before the
ValidationPipe ever sees the body); with a MEMBER token it returns 403;
with a MANAGER token it reaches the pipe and returns 400. Covered in
`test/phase4-rbac.e2e-spec.ts` ("applies guard-before-pipe precedence").

**Why it matters for leakage.** If validation ran first, an
unauthenticated attacker could probe validation rules, DTO shapes, and
field constraints without any credentials — free reconnaissance. Failing
at the guard means unauthenticated requests learn nothing except "401".

## V4.3 ★ Why argon2id and not SHA-256 or a plain salted hash? What does the salt do, what does memory-hardness add, and why cap password length?

**Concept.** Passwords must be stored with a slow, salted, memory-hard
KDF so that a leaked database does not allow fast offline cracking.

- **SHA-256 / fast hashes** are designed to be fast — billions of guesses
  per second on a GPU. A plain salted fast hash only stops precomputed
  rainbow tables; the per-guess cost is still negligible.
- **Salt** (unique random value per password, stored inside the PHC
  encoded hash) ensures identical passwords hash differently and defeats
  precomputation across all users.
- **Memory-hardness** (Argon2id's memory cost) forces each guess to
  allocate and fill tens of MiB of RAM, which is cheap on a normal server
  core but expensive and parallelism-limiting for GPU/ASIC crackers.
  Argon2id combines Argon2i (data-independent, side-channel resistant
  first half) and Argon2d (data-dependent) modes.

**In this code.** `PasswordHasher` (`src/auth/password-hasher.service.ts`):
Argon2id, memoryCost 19 MiB, timeCost 2, parallelism 1, hashLength 32 —
measured median 31.9 ms on the development machine (7 samples, see
`docs/phase4-final-verification.md`). The curriculum target band is
roughly 100–300 ms; the measured value is lower because this host is
fast — the parameters meet the OWASP minimum baseline (19 MiB is the
floor recommendation) and were not weakened to hit the band.

**Why cap password length (12–128).** Argon2 processes the whole input;
uncapped passwords are a CPU/memory DoS vector (hashing a 10 MB password
is expensive), and very long inputs can hit limits in underlying
libraries. The minimum (12) enforces entropy; the maximum (128) bounds
work per request. No composition rules — length, enforced by the DTO
(`RegisterDto`/`CreateUserDto` `@Length(12, 128)`), is the policy.

## V4.4 ★ Explain refresh rotation and reuse detection step by step. Which attack does reuse detection catch, and which race did you have to close?

**Concept.** Access tokens are short-lived (15 min) and state`; refresh
tokens are long-lived, rotating, and stored server-side only as SHA-256
hashes grouped into a **family** (one family per login/register).

**The algorithm** (`AuthService.refresh`, `src/auth/auth.service.ts`),
matching curriculum §4.3:

1. Verify the presented refresh JWT (signature, alg, iss, aud, exp).
   Failure → 401.
2. Load the stored row by `jti` + user + family; compare SHA-256 hashes.
   Mismatch → 401.
3. If `usedAt` or `revokedAt` is already set, this is **reuse**: revoke
   every token in the family and return 401.
4. Otherwise, in one transaction: conditionally mark the row used
   (`WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL`) and insert
   the next token in the same family. Zero rows affected means a
   concurrent refresh won → treat as reuse.
5. Return a new access + refresh pair. The family revocation on reuse is
   deliberately performed **outside** the failed rotation transaction —
   throwing inside it would roll the revocation back.

**Attack caught.** Token theft/replay: if an attacker steals a refresh
token and uses it, the legitimate client later presents the already-used
token (or vice versa). Reuse of a spent token is near-proof of theft, so
the whole family is revoked, forcing re-authentication — the attacker
and victim both lose the session, which is the safe outcome.

**Race closed.** Two simultaneous refreshes with the same token: both
pass step 3. The conditional update makes exactly one of them affect 1
row; the loser affects 0 and is treated as reuse. Proven against real
PostgreSQL in `test/postgres-api.e2e-spec.ts` ("allows only one
concurrent refresh and revokes the winning replacement").

## V4.5 What can you not do with stateless tokens, and how does your design bound the damage?

**Concept.** A stateless access token cannot be revoked before it
expires — there is no server-side lookup to consult. logout, password
change, role demotion, and account deactivation cannot take effect on an
already-issued access token immediately.

**How the damage is bounded here** (ADR 0001, `docs/adr/0001-access-token-validation.md`):

- Access lifetime is short (default 900 s = 15 min), capping the exposure
  window.
- The guard trusts claims (no per-request DB read — the deliberate
  trade-off), but `/auth/me` re-checks the database and requires
  `isActive`.
- Refresh re-reads the user from the database and requires `isActive:
  true`, and issues the new access token with the user's **current**
  role — so a demoted/deactivated user cannot renew privileges.
- Refresh tokens are revocable server-side (family revocation on logout
  and on reuse), which is the actual session kill-switch.

**Trade-off you should name.** Checking the DB on every request gives
instant revocation but adds a read per request and couples availability
to the database; the alternative accepted here is bounded staleness
(max 15 min) documented in the ADR.

## V4.6 What are `alg: none` and algorithm-confusion attacks, and what did you configure against them?

**Concept.**

- `alg: none`: an unsigned token whose header says "no signature". A
  verifier that trusts the header's `alg` accepts it with no HMAC check —
  anyone can forge any claims.
- Algorithm confusion: the token header requests a different algorithm
  (e.g. RS256→HS256 confusion in asymmetric setups), tricking the
  verifier into using a public key as an HMAC secret.

**Defence in this code** (`AccessTokenService.verify`,
`src/auth/access-token.service.ts`, and the mirror in
`RefreshTokenService`):

- The algorithm is **pinned by the server**: the header must be exactly
  `{ alg: 'HS256', typ: 'JWT' }`; anything else is rejected before any
  signature work. The token never chooses the verification algorithm.
- HMAC-SHA256 with the server-only secret, compared with
  `crypto.timingSafeEqual` (constant-time, no early-exit leak).
- Issuer, audience, `iat`/`exp` window, and required claim types are all
  validated; malformed/oversized tokens are rejected.
- Access and refresh tokens use **different secrets** (enforced at boot
  in `src/config/env.validation.ts`), so a refresh token cannot be
  replayed as an access token.

Tests: `src/auth/access-token.service.spec.ts` (alg:none rejected,
tampered signature, wrong iss/aud, expired) and
`test/phase4-token-rejection.e2e-spec.ts` (HTTP-level variants).

## V4.7 Where would a browser client keep these tokens (memory, localStorage, httpOnly cookie)? What changes on the server for each, considering XSS and CSRF?

**Concept.** The current API is transport-agnostic: tokens travel in the
`Authorization: Bearer` header / JSON body, which fits non-browser
clients (this project's REST Client examples, mobile apps, server-side
callers). A browser changes the calculus:

- **Memory (JS variable):** unreachable by other scripts and not sent
  automatically, so XSS cannot read it via storage — but it is lost on
  page reload (refresh silently), and any XSS running in the page context
  can still use it while present. Access token in memory is the common
  SPA pattern.
- **localStorage:** survives reloads and is trivially readable by *any*
  script on the origin — one XSS anywhere steals persistent tokens.
  Generally discouraged for refresh tokens.
- **httpOnly cookie:** JavaScript cannot read it at all (XSS cannot
  exfiltrate it), but the browser attaches it automatically, so the
  server must defend CSRF: `SameSite` attributes, CSRF tokens or
  origin checks, and careful CORS allow-lists.

**What changes server-side.** With cookies: the refresh (and possibly
access) token moves from JSON body/`Authorization` header to
`Set-Cookie` with `HttpOnly; Secure; SameSite=Lax|Strict; Path=/auth`,
CSRF protection becomes mandatory for cookie-authenticated mutations,
and CORS must be origin-restricted (no wildcard with credentials).
Refresh rotation/reuse detection and family revocation work unchanged —
they are server-side regardless of transport. Bearer-header clients are
immune to CSRF by design (browsers never attach `Authorization`
automatically), which is why the current header scheme needs no CSRF
defence, at the cost of the client owning storage security.

## V4.8 `Reflector.get` versus `getAllAndOverride` versus `getAllAndMerge`: give a case where the wrong choice opens a hole.

**Concept.** `Reflector.get` reads metadata from only one target
(handler *or* controller, depending on what you pass) — if you ask the
wrong target, you get `undefined`. `getAllAndOverride` checks handler
first, then controller, and the first defined value wins.
`getAllAndMerge` merges arrays/values from both levels.

**The hole.** Suppose a controller class carries `@Roles(ADMIN)` as a
safety net and one handler overrides it with `@Roles(MEMBER)`. With
`getAllAndMerge`, the effective roles are the **union** — ADMIN *and*
MEMBER routes silently widen: a developer tightening or loosening one
handler actually merges both. Conversely, with plain `get(handler)` on a
route whose metadata lives on the class, you read `undefined` and a
naive guard treats "no roles required" as "allow everyone" — the
endpoint becomes open to MEMBERs.

**In this code.** Both guards use `getAllAndOverride`
(`src/auth/jwt-auth.guard.ts` for `@Public()`,
`src/auth/roles.guard.ts` for `@Public()` and `@Roles()`): handler
metadata intentionally overrides controller metadata, the standard Nest
convention, and undefined metadata has one documented meaning per guard
(public → skip auth; no roles → any authenticated role). The failure
mode to name: handler-level `@Public()` on a sensitive route would win
over a class-level lock-down — which is why public markers are only on
the four auth routes and are grep-able.

## V4.9 ★ Define BOLA/IDOR. Show the exact lines that stop it on `PATCH /tasks/:taskId`. Why 404 cross-tenant but 403 for a same-tenant member without rights?

**Concept.** BOLA (Broken Object Level Authorization), aka IDOR
(Insecure Direct Object Reference): an attacker supplies an object ID
that belongs to someone else and the API acts on it because it checked
authentication (and maybe roles) but never ownership/tenancy for *that
object*.

**Where it is stopped here.** Two layers, in order:

1. **Tenant scope at the repository.** `TasksService` loads the task via
   `findById(orgId, taskId)` scoped by the verified token's `org` claim
   — a task from another organization is indistinguishable from missing
   → 404. Every repository method takes `organizationId` first (G8).
2. **Ownership policy in the service.**
   `src/tasks/tasks.policy.ts` (`canModifyTask` / `canDeleteTask`) is
   called by `TasksService.updateTask`/`deleteTask` after the scoped
   load: ADMIN/MANAGER may act on any task in their org; a MEMBER may
   update only tasks they created or are assigned to (and may never
   change `assigneeId`), and delete only tasks they created. Failing
   that → 403.

**Why 404 cross-tenant but 403 same-tenant.** 404 for another tenant's
resource avoids confirming that the resource exists at all in someone
else's organization (no existence oracle across tenants). 403 for a
same-tenant MEMBER is safe and more useful: the resource is in *their*
organization, they are authenticated, and the denial is about rights,
not existence — this matches the curriculum RBAC matrix ("Same tenant
but not permitted is 403. Different tenant is 404."). Covered in
`test/phase4-rbac.e2e-spec.ts`.

## V4.10 Why are org and role in the access token, what does that cost, and how long can a demoted admin keep acting as admin?

**Concept.** Putting `org` and `role` in the signed claims lets every
guard and repository scope decisions without a database round-trip per
request: `JwtAuthGuard` → `request.user`, `RolesGuard` reads `role`,
services pass `user.org` into every repository call. The verified token
is the *only* identity source (C4.2) — headers/bodies cannot override it
(proven by the forged-`X-Org-Id` test in `test/phase4-rbac.e2e-spec.ts`).

**The cost.** Claims are a snapshot at issuance. Role changes and
deactivation do not propagate until the token expires or is refreshed —
a demoted ADMIN keeps acting as ADMIN on role-guarded routes for at most
the remaining access-token lifetime (**≤ 15 minutes**, default TTL 900 s).
Refresh re-reads the database, so the *next* pair carries the current
role and an inactive account gets none. This trade-off (stateless speed
vs immediate revocation) is the ADR 0001 decision, with `/auth/me`
re-checking `isActive` as the one eager path.

## V4.11 What is account enumeration? Where does your API still leak it, and what are the mitigations?

**Concept.** Enumeration is any difference that lets an attacker learn
whether an account/email/organization exists: distinct error messages,
distinct status codes, or measurably different response times.

**Mitigations in place.**

- Login failures (unknown email, wrong password, inactive user) return
  the same generic 401 `Invalid credentials` — byte-identical bodies are
  asserted over HTTP in `test/phase4-sensitive-data.e2e-spec.ts` (AC4.1).
- Unknown emails (and inactive accounts) still run an Argon2 verify
  against a precomputed dummy hash (`PasswordHasher.verifyDummy`,
  C4.9), equalizing timing so response time does not reveal existence.
- Rate limiting (Checkpoint 6) throttles credential guessing per IP.
- Cross-tenant resource access returns 404, not 403, so IDs do not leak
  existence across tenants.

**Where it still leaks (be ready to name these).**

- Registration returns 409 for a duplicate email — that inherently
  confirms the email is registered. (Industry-standard trade-off for a
  public sign-up endpoint; mitigated by rate limiting.)
- `POST /users` (ADMIN-only) also returns 409 on duplicate email, but
  only an authenticated ADMIN of that org can observe it.
- Timing equalization is approximate: dummy verify matches the Argon2
  work, but network jitter and the (intentional) 429 boundary still
  carry small signals.

## V4.12 Why must the tenant never come from a header or body after this phase? Show the test that proves it.

**Concept.** In Phases 1–3 the tenant came from an `X-Org-Id` header —
a stand-in anyone can forge. Trusting a client-supplied tenant in
Phase 4 would make authentication theatre: any authenticated user could
name any organization. The verified JWT is the only trustworthy source
because its `org` claim is signed by the server at issuance (C4.2); a
client cannot mint a token for another org, and the server ignores any
`X-Org-Id` header or body/query org fields entirely (they are not read,
and DTO validation rejects org fields in bodies).

**The proof.** `test/phase4-rbac.e2e-spec.ts` ("keeps tenants isolated…")
sends a forged `X-Org-Id: <org B>` alongside an org A token and shows
org A's data is returned; cross-tenant IDs return 404 regardless of
headers. `test/phase4-users.e2e-spec.ts` adds the user-management version
(cross-tenant user reads/patches → 404), and
`test/phase4-sensitive-data.e2e-spec.ts` shows registration rejects a
client-supplied `organizationId` with 400 and creates nothing.
Repository-level, every tenant-owned query carries `organizationId`
from the token (G8) — inspect `src/tasks/Repositories/tasks.repository.postgres.ts`
and `src/users/repositories/users.repository.postgres.ts` for the
pattern.
