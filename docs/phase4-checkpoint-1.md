# Phase 4 — Checkpoint 1: Registration foundations

## Delivered

- Added Argon2id password hashing and verification.
- Added `POST /api/v1/auth/register`.
- Registration creates an organization and its first ADMIN user in one TypeORM transaction.
- Email is trimmed and lowercased; a database unique constraint is the final duplicate-email guard.
- Passwords are accepted from 12 through 128 characters. No composition rules are imposed.
- The response is explicitly mapped and never contains `passwordHash`.
- Registration does not accept a role field. The global ValidationPipe rejects unknown properties.
- Added organization slugs and account role/active state.
- Existing users are marked inactive and receive a non-usable legacy password sentinel. They require an account recovery/onboarding flow before login.

## Password-hashing parameters

The implementation uses Argon2id with:

| Parameter | Value |
| --- | ---: |
| Memory | 19,456 KiB (19 MiB) |
| Iterations | 2 |
| Parallelism | 1 |
| Output | 32 bytes |

The encoded PHC string stores the algorithm, parameters, random salt, and digest. Use `PasswordHasher.verify()` to check a supplied password; never hash again with a new salt and compare strings.

Run `npm run auth:benchmark` on the target runtime machine and record the median result in the PR. No benchmark result is claimed by this remote implementation session.

## Migration safety

The migration does not rewrite the initial schema migration. It adds columns, backfills existing organization slugs, gives legacy accounts a non-usable password sentinel, marks them inactive, and then applies NOT NULL/unique constraints.

For a rolling production deployment, use an expand/contract rollout: add nullable columns first, deploy code that writes the new fields, backfill and resolve duplicate emails, then enforce NOT NULL/unique constraints in a follow-up migration. The committed migration is suitable for the project's controlled migration workflow; it is not a substitute for that staged production rollout.

## Deliberate checkpoint boundary

The curriculum's final registration contract returns access and refresh tokens. Token issuance belongs to checkpoint 2, so this checkpoint returns the created organization and safe user profile only. Checkpoint 2 must extend the response with the token envelope without changing the transaction/security guarantees established here.

## Verification still required

- Run `npm ci`, `npm run type-check`, `npm run lint`, `npm run build`, `npm test`, and the PostgreSQL schema integration suite against a dedicated test database.
- Run `npm run auth:benchmark` on the target machine and record measured latency.
- Exercise the scenarios in `docs/http/phase4-auth.http`.
