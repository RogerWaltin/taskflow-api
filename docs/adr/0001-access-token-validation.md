# ADR 0001: Access-token validation

- Status: Accepted for Phase 4 Checkpoint 3
- Date: 2026-12-16

## Context

Checkpoint 2 issues short-lived HS256 JWT access tokens using the Node.js crypto module. The repository does not currently depend on `@nestjs/jwt`, `@nestjs/passport`, or `passport-jwt`. Checkpoint 3 must validate the existing token contract without changing its claims or introducing an unrelated token format.

The curriculum permits a Passport/JWT integration or a hand-written authentication guard. This checkpoint keeps the existing small signing provider and adds explicit verification rather than adding a second JWT abstraction.

## Decision

- Keep signing and verification together in `AccessTokenService`.
- Pin verification to HS256. Reject tokens that advertise another algorithm or a non-JWT type.
- Verify the HMAC signature with `timingSafeEqual`.
- Validate issuer, audience, issued-at, expiry, and the required identity/role claims.
- Register `JwtAuthGuard` globally with `APP_GUARD`: routes are protected by default.
- Mark only registration, login, refresh, and logout public with `@Public()` (refresh/logout were added in Checkpoint 4); use `Reflector.getAllAndOverride` so handler metadata takes precedence over controller metadata.
- Attach the verified claims to `request.user`; `@CurrentUser()` exposes that identity to handlers.
- `GET /auth/me` reloads the active user from the database using both subject and organization claims, then explicitly maps a safe profile response.

## Consequences and trade-offs

- No JWT/Passport runtime dependency or lockfile change is required.
- The application owns JWT parsing and verification; the verifier therefore has focused tests for malformed tokens, signature, algorithm, issuer, audience, and expiry.
- The global guard validates signed claims but does not query the database on every request. A role change or account deactivation can therefore take effect on other protected routes only after the short-lived access token expires (default 15 minutes). The `/auth/me` endpoint separately confirms that the account remains active.
- Refresh-token renewal (Checkpoint 4) re-reads the user from the database and requires `isActive: true` before issuing a new pair, so a deactivated account cannot extend its session beyond the current access token's lifetime; the new access token also carries the user's current role.
- Checkpoint 5 will add role and ownership authorization; this checkpoint only establishes authentication.
- Existing project/task endpoints still use their temporary `X-Org-Id` tenant context until the later identity/authorization migration. The header is not read by the JWT guard and is not used by `/auth/me`.

## Alternatives considered

1. **Passport with passport-jwt:** a standard Nest integration, but it introduces several dependencies and requires adapting the already implemented manual token issuer.
2. **`@nestjs/jwt` / `JwtService`:** reduces custom JWT parsing, but also requires a package and lockfile change. This checkpoint instead preserves the existing issuer and verifies its exact format.
3. **Database lookup on every guarded request:** provides immediate deactivation/role-change propagation but adds a database read to every request. With 15-minute access tokens, this checkpoint chooses stateless verification; refresh-token rotation and account lifecycle controls are addressed in later work.

## Security constraints

Never accept an algorithm from the token header as the verification algorithm. Never expose password hashes or token contents in error responses or logs. All authentication failures return 401 and include `WWW-Authenticate: Bearer`.
