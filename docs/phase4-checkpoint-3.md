# Phase 4 — Checkpoint 3: JWT strategy, authentication guard, public routes, current user

## Scope

This checkpoint verifies the access tokens issued by checkpoint 2, protects routes by default, marks registration/login public, and exposes the verified identity through `@CurrentUser()`. It adds `GET /api/v1/auth/me`.

## Request flow

1. Nest runs the global `JwtAuthGuard` before the controller handler.
2. The guard checks `@Public()` metadata. Public registration/login skip bearer authentication.
3. Protected requests must contain an `Authorization: Bearer <token>` header.
4. `AccessTokenService.verify` pins HS256, checks the HMAC with a constant-time comparison, and validates issuer, audience, issued-at, expiry, subject, organization, and role.
5. The guard attaches the verified claims to `request.user`.
6. `@CurrentUser()` reads that identity for `GET /auth/me`.
7. The service reloads the active user by both user ID and organization ID and maps only safe profile fields.

## Important boundaries

- Refresh tokens, rotation, reuse detection, and logout are not part of this checkpoint.
- Role guards, `@Roles()`, and resource ownership policies are later work.
- Existing project/task routes still use the legacy `X-Org-Id` context pending the later migration checkpoint.
- Access tokens are stateless. A deactivation or role change may take up to the access-token TTL to affect other guarded routes. The default TTL is 900 seconds.

## Verification

Run locally after pulling the branch:

- `npm run format:check`
- `npm run lint`
- `npm run type-check`
- `npm run build`
- `npm test`
- `npm run test:e2e`

Then use `docs/http/phase4-auth.http` to register/login, call `GET /api/v1/auth/me` without a token (401 + `WWW-Authenticate: Bearer`), call it with a valid access token (200), and try a tampered/expired token (401). The remote editing session cannot execute these local commands or HTTP checks, so do not treat the checkpoint as verified until they are run.
