# Phase 4 — Checkpoint 4: Refresh tokens, rotation, reuse detection, logout

## Scope

This checkpoint adds long-lived refresh sessions while keeping access tokens short-lived. Registration and login return an access/refresh pair. Refresh rotates the presented token, and reuse revokes the entire token family. Logout revokes the family and is idempotent.

## Data model

The `refresh_tokens` table stores:

- `id`: UUID and the refresh JWT's `jti`.
- `user_id`: owning user, cascading on user deletion.
- `family_id`: shared by tokens descended from one login/registration session.
- `token_hash`: SHA-256 hex digest of the complete refresh token; raw tokens are never stored.
- `expires_at`, `used_at`, `revoked_at`, and `created_at`.
- Indexes on `user_id` and `family_id`.

The migration is forward-only and registered in both the CLI DataSource and PostgreSQL test DataSource.

## Configuration

- `JWT_REFRESH_SECRET`: required, at least 32 characters, and must differ from `JWT_ACCESS_SECRET`.
- `JWT_REFRESH_TTL_SECONDS`: defaults to 604800 (7 days).
- Access-token settings remain unchanged: default lifetime 900 seconds.

Use separate random secrets in your local `.env`. Do not reuse the example placeholders outside tests.

## Endpoints

| Endpoint | Authentication | Success |
| --- | --- | --- |
| `POST /api/v1/auth/register` | Public | 201 with safe organization/user data and token pair |
| `POST /api/v1/auth/login` | Public | 200 with token pair |
| `POST /api/v1/auth/refresh` | Public route; refresh JWT required in body | 200 with rotated token pair |
| `POST /api/v1/auth/logout` | Public route; refresh JWT accepted in body | 204 |

Refresh and logout are public only in the sense that the global access-token guard does not require an access bearer header. Each endpoint handles the refresh token explicitly.

## Rotation and replay behavior

1. Verify the refresh JWT's three-part structure, HS256 algorithm, signature, issuer, audience, and expiry.
2. Load the row by `jti`, subject, and family. Compare the SHA-256 token hash using `timingSafeEqual`.
3. If the token is already used or revoked, revoke every unrevoked row in its family and return 401.
4. Otherwise, in one database transaction, conditionally update the presented row only where `used_at IS NULL AND revoked_at IS NULL`, then insert the replacement in the same family.
5. If the conditional update affects zero rows, a concurrent request won. Commit no replacement, revoke the family outside that transaction, and return 401.

The family revocation after a lost race is intentionally outside the failed rotation transaction. Throwing inside that transaction would roll back the revocation. Two concurrent refreshes should therefore produce one 200 and one 401, and the winner's replacement token should then also return 401 after the family is revoked.

Logout verifies and identifies the presented token when possible, then revokes the family. Malformed, unknown, or already-revoked tokens still receive 204. Database failures are not silently swallowed.

## Verification

Run:

```bash
npm run format:check
npm run lint
npm run type-check
npm run build
npm test
npm run test:e2e
```

Then apply the migration to a dedicated local database and exercise the flows in `docs/http/phase4-auth.http`. In particular, verify rotation, replay, logout, and two concurrent refresh requests. The remote implementation session did not run these commands or connect to PostgreSQL; implementation is not equivalent to tested or demonstrated acceptance.

## Security notes

- Access and refresh tokens are signed with separate secrets.
- Only the refresh-token hash is persisted.
- Signature comparisons and token-hash comparisons use `timingSafeEqual`.
- Token values and signing secrets must not be written to logs or unintended responses.
- A refresh token is a bearer credential. Keep it out of source control, screenshots, and shared logs.
