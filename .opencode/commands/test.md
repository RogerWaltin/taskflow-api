---
description: Run CI checks locally and fix failures immediately
agent: build
---

# /test — Stage 2 of 4: verify and repair

You are in Stage 2 of the user's workflow:
`/build` → `/test` → `/audit` → `/commit`. Your job is to run the same
quality checks CI runs (`.github/workflows/ci.yml`), and **fix failures
yourself right away** instead of reporting them and waiting.

## Before running checks

1. Read `AGENTS.md` and follow the repository instructions.
2. Inspect `package.json` scripts and `.github/workflows/ci.yml`. Use
   the scripts that actually exist; do not assume names.
3. Inspect `git status` and the diff. Preserve all existing changes;
   never discard or overwrite unrelated user work.
4. Confirm you are on the feature branch from `/build` (not `main`).
   If you are on `main`, say so — the user probably skipped `/build`;
   you may still run checks, but do not branch or commit anything.

## Checks to run (mirroring CI)

Run these, in CI order:

1. **Format check** — `npm run format:check`
2. **Lint** — `npm run lint`
3. **Type-check** — `npm run type-check`
4. **Build** — `npm run build`
5. **Unit + PostgreSQL integration tests** —
   `npm test -- --no-file-parallelism`
6. **PostgreSQL E2E tests** —
   `npm run test:e2e -- --no-file-parallelism`
7. `git diff --check`

CI runs steps 5–6 with `DATABASE_TEST_URL` pointing at a PostgreSQL
`taskflow_test` database (host port `5433`), which enables the opt-in
real-database suites. Locally:

- If a local test database is available (e.g. `docker compose` is up
  and `DATABASE_TEST_URL` can point at `taskflow_test`), run steps 5–6
  with it, exactly like CI.
- If it is not available, run the suites without it and report
  clearly that the PostgreSQL integration/E2E suites were **skipped,
  not passed**. Never claim "CI-equivalent pass" unless every CI step
  actually ran green.

Do not run `npm ci` unless installation is genuinely required.

## Fixing failures — immediately, in this session

When a check fails:

1. Read the output, find the specific root cause.
2. **Fix it now**, minimally and within the current branch's scope:
   - Formatting/lint/type errors: fix the code (run Prettier only on
     the affected files, not a wholesale reformat of untouched files).
   - Build errors: fix the actual compile problem.
   - Failing tests: fix the implementation bug the test exposes if it
     is within this branch's scope. If the *test itself* is wrong
     (contradicts the prompt or existing established behaviour), fix
     the test and explain why. If a functional/design decision is
     genuinely needed from the user, stop and report that one decision
     instead of guessing.
3. Re-run the failed check.
4. Once each failure is fixed, re-run the **full** applicable suite
   again to confirm the fixes broke nothing else.
5. If a failure is caused by the environment (missing database,
   unavailable service, no secrets, dead network), do not fake a pass:
   report it as a blocker with the exact error.

Never "fix" a check by weakening it:

- Do not skip, delete, disable, or loosen tests, lint rules, type
  checks, or formatting rules to make the run green.
- Do not add `any`, `@ts-ignore`, eslint-disable comments, or similar
  escape hatches unless the existing codebase already uses that exact
  pattern in the same context and you explain why.

Pre-existing failures in files this branch did not touch: fix only if
trivial and formatting-only in a touched file. Otherwise leave them,
report them separately as pre-existing, and do not reformat the repo
wholesale.

## Boundaries

- This command repairs **check failures**. It is not a general bug
  hunt — that is `/audit`, which reports findings for the user to
  approve. If you notice a likely bug that no check caught, list it
  under "Noticed, left for /audit" and do not fix it here.
- Do not add features or refactor unrelated code.
- Do **NOT** commit, `git add`, push, open PRs, or merge. Fixes stay
  uncommitted alongside the `/build` changes.
- Do not update `docs/PROGRESS.md` to "tested" unless the user asks;
  report the evidence and let the workflow record it later.

## Final report

Summarize:

- Table of every check run: command, result (pass / failed-then-fixed /
  skipped / blocked), with test counts where relevant.
- Files changed to fix failures, and why each fix was needed.
- Anything that could not be run, with the exact reason.
- Bugs noticed but deliberately left for `/audit`.
- State explicitly whether the branch now passes every applicable
  check. Only say "passes" when every applicable check actually ran
  green in this session.

Stop after reporting. Next step is for the user: `/audit`.

## Optional scope

If the user supplied an argument with `/test`, focus the run on it
(e.g. a single spec file or one check) and say so in the report.
Otherwise run the full suite above.

$ARGUMENTS
