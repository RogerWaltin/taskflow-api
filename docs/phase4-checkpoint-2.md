# Phase 4 — Checkpoint 2: Login and access-token issuance

## Scope

This checkpoint adds login and issues short-lived access tokens. Refresh-token storage/rotation, token verification in request guards, and authorization remain later checkpoints.

## Implemented

- Added `POST /api/v1/auth/login` with a validated `LoginDto`.
- Login normalizes the email, loads the user by globally unique email, explicitly selects the `passwordHash`, and verifies the submitted password through the existing Argon2id `PasswordHasher`.
- Unknown emails and inactive accounts use a lazily generated dummy Argon2id hash. Wrong passwords verify against the account hash. All three failure cases return `401 Invalid credentials`.
- Added a shared `AccessTokenService` used by both registration and login.
- Access tokens use HS256 and contain `sub`, `org`, `role`, `iss`, `aud`, `iat`, `exp`, and `jti`.
- The token response is explicitly whitelisted: `tokenType`, `accessToken`, and `expiresIn`. Registration retains its explicit organization/user mapping and now includes the access-token envelope.
- Added fail-fast settings: `JWT_ACCESS_SECRET` (required, at least 32 characters), `JWT_ACCESS_TTL_SECONDS` (default 900), `JWT_ISSUER` (default `taskflow`), and `JWT_AUDIENCE` (default `taskflow-api`).
- Updated the example environment file, Swagger public-route documentation, HTTP examples, and focused tests.

## Token-signing implementation choice

The token is currently assembled and signed with Node's built-in `crypto.createHmac('sha256', ...)`, rather than adding a JWT package dependency. This keeps the dependency set unchanged and keeps the signing logic in one small provider, but it means the application owns JWT serialization/signing details. The next checkpoint must verify tokens with HS256 explicitly pinned and validate issuer, audience, and expiry. Review this choice against the curriculum's `@nestjs/jwt` / `JwtService` guidance and record the final decision in ADR 0001 before Phase 4 sign-off.

## Deliberate boundaries

- No refresh token is issued yet. Refresh-token signing, persistence, rotation, and reuse detection belong to the refresh-token checkpoint.
- No JWT verification or global authentication guard is added here. Verification, algorithm pinning, issuer/audience/expiry checks, and secure-by-default routing belong to the next JWT-strategy/guard checkpoint.
- The token is signed, not encrypted. Its payload is readable by anyone who has the token; do not place secrets in claims.
- Existing project/task routes still use the temporary `X-Org-Id` stand-in until the guard and identity migration checkpoint.

## Configuration

Generate a strong random secret and set it as `JWT_ACCESS_SECRET`. Do not commit a real secret. The TTL is configurable so expiry behavior can be tested with a short value such as one second.

## Verification status

The remote implementation session updated the source and added tests, but it did not execute the repository locally. Do not treat the checkpoint as verified until the developer runs:

- `npm run type-check`
- `npm run lint`
- `npm run format:check`
- `npm run build`
- `npm test`
- The HTTP scenarios in `docs/http/phase4-auth.http` against a dedicated test database.

Also inspect a decoded token locally to confirm its claims and verify that the token signature is valid. Never paste a real signing secret or production token into logs or a PR.
