# ADR 0002: Refresh-token rotation and reuse detection

- Status: Accepted for Phase 4 Checkpoint 4
- Date: 2026-12-16

## Context

TaskFlow issues short-lived HS256 access tokens. Long-lived sessions require refresh credentials that can be rotated, revoked, and replay-detected without storing raw bearer tokens.

## Decision

- Use a separate `JWT_REFRESH_SECRET` and configurable seven-day default TTL.
- Sign refresh JWTs with HS256 and validate the algorithm, signature, issuer, audience, and expiry.
- Set the JWT `jti` to the refresh-session row UUID and include `sub` and `fam`.
- Store SHA-256 hex digests of complete refresh tokens, never raw refresh token strings.
- Treat all tokens descended from one login/registration as a family.
- Rotate by conditionally marking the presented token used and inserting its replacement in the same transaction.
- Treat a used/revoked token or a failed conditional update as reuse; revoke every still-active token in that family.
- Perform family revocation after a lost concurrent-update race outside the rotation transaction so it cannot be rolled back with the failed rotation.
- Logout is idempotent and returns 204 for invalid, unknown, or already-revoked refresh tokens.

## Concurrency

The conditional update is the serialization point. PostgreSQL allows one concurrent transaction to change a row from unused to used. A competing transaction waits and then affects zero rows because the predicate no longer matches. The losing request revokes the family after its transaction completes. The expected observable result is one successful refresh and one 401, followed by rejection of the winner's replacement token.

This behavior still requires execution against PostgreSQL; unit tests alone cannot prove database locking semantics.

## Consequences and trade-offs

- A database lookup and write are required for refresh, but ordinary access-token validation remains stateless.
- Reuse detection intentionally invalidates the whole session family, including a replacement token just issued to a concurrent winner.
- Raw refresh tokens are returned only at the intended registration/login/refresh boundary and are not stored.
- The design uses Node's built-in crypto and TypeORM rather than adding a JWT package.
