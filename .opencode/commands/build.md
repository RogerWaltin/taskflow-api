---
description: Branch from main, implement instructions, run CI checks and fix failures, then commit and push the feature branch
agent: build
---

# /build — branch + implement + verify + commit + push

You are in Stage 1 of the user's workflow:
`/build` → `/audit`. This command **branches from `main`, implements
the prompt, runs the same quality checks CI runs and fixes failures,
then commits the work and pushes the feature branch to the remote**.
The code is on the remote branch when you finish, but no pull request
exists yet. Independent review belongs to `/audit`. Do not do its job
here: this command fixes failures the CI checks actually report, it
is not a general bug hunt (that is `/audit`, which reports findings
for the user to approve).

## Before editing

1. Read `AGENTS.md`, the relevant part of `docs/PROGRESS.md`, and the
   relevant curriculum section in `docs/TASKFLOW-CURRICULUM.md`.
2. Inspect the prompt below in full before touching any file.
3. Inspect `package.json` scripts and `.github/workflows/ci.yml`
   before the verification stage below. Use the scripts that actually
   exist; do not assume names.
4. Check `git status` and the current branch.
   - Preserve all existing user changes. If there are unrelated
     uncommitted changes, stop and report them — do not sweep them into
     this work, and do not discard them.
   - If you are already on a non-`main` feature branch with uncommitted
     work from an interrupted attempt at this same task, continue on
     that branch. Do not create a second branch for the same task.
5. Determine the branch name:
   - Use the branch name if the prompt specifies one.
   - Otherwise derive it from the phase/checkpoint in the prompt,
     following existing names (`phase4/checkpoint-3-jwt-auth-guard`,
     `phase4/checkpoint-4-refresh-token-rotation`): lowercase,
     `phase<N>/checkpoint-<M>-<short-slug>`.
   - If the phase/checkpoint cannot be determined safely, ask one
     short question before branching or editing. Do not guess a
     checkpoint number.

## Create the branch (pushed to the remote at the end of /build)

If you are on `main` with a clean tree:

1. `git fetch origin`
2. `git pull --ff-only origin main` (stop and report if this conflicts
   or is not fast-forwardable — never force anything)
3. `git checkout -b <branch>`

If you are already on the correct feature branch, continue there.

## Implement — follow the prompt to the T

- Treat the prompt below as the authoritative task specification.
  Implement exactly what it asks — no more, no less.
- Inspect the existing implementation and tests first; imitate the
  patterns already in the codebase (naming, modules, repository
  abstractions, DTO/mapper/test conventions, `.js` ESM imports).
- Creative liberties are for *implementation mechanics only* where the
  prompt is silent (small internal naming, matching an established
  NestJS/TypeORM idiom, reusing an existing helper). Keep them to the
  minimum needed to make the specified behaviour work.
- **Do not invent**: no extra features, endpoints, fields, dependencies,
  abstractions, or requirements; no later-phase work; no unrelated
  refactors; no complex or novel designs when a simple existing-pattern
  solution fits the prompt. When in doubt, pick the smallest change
  consistent with existing code and list it under "Assumptions" in your
  final report.
- If the prompt conflicts with `AGENTS.md` or the curriculum, or leaves
  public/API behaviour genuinely ambiguous, stop and ask one focused
  question instead of guessing. Minor internal choices do not need a
  question — record them as assumptions.
- Include focused tests, HTTP examples, or `docs/PROGRESS.md` updates
  only when the prompt/checkpoint scope calls for them. If you update
  `PROGRESS.md`, record the work as *implemented* only — never tested,
  demonstrated, or signed off (that evidence comes later).

## Verify before pushing — run the CI checks and fix failures

Once implementation is complete — and **before** committing or pushing
— run the same quality checks CI runs (`.github/workflows/ci.yml`),
in CI order:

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

### Fixing failures — immediately, in this session

When a check fails, fix it now, minimally and within this task's
scope, then re-run the failed check. Once each failure is fixed,
re-run the **full** applicable suite again to confirm the fixes broke
nothing else.

- Read the output, find the specific root cause.
- Formatting/lint/type errors: fix the code (run Prettier only on
  the affected files, not a wholesale reformat of untouched files).
- Build errors: fix the actual compile problem.
- Failing tests: fix the implementation bug the test exposes if it
  is within this task's scope. If the *test itself* is wrong
  (contradicts the prompt or existing established behaviour), fix
  the test and explain why. If a functional/design decision is
  genuinely needed from the user, stop and report that one decision
  instead of guessing (**do not commit or push** in that case).
- Environment failures (missing database, unavailable service, no
  secrets, dead network): do not fake a pass — report it as a blocker
  with the exact error, and say plainly whether the push proceeded.

Never "fix" a check by weakening it, and never fix a failure by
compromising functionality, going past this task's/module's scope, or
making the code needlessly complicated:

- Do not skip, delete, disable, or loosen tests, lint rules, type
  checks, or formatting rules to make the run green.
- Do not add `any`, `@ts-ignore`, eslint-disable comments, or similar
  escape hatches unless the existing codebase already uses that exact
  pattern in the same context and you explain why.
- Do not add features or refactor unrelated code to make a check pass.

Pre-existing failures in files this branch did not touch: fix only if
trivial and formatting-only in a touched file. Otherwise leave them,
report them separately as pre-existing, and do not reformat the repo
wholesale.

If you notice a likely bug that no check caught, list it under
"Noticed, left for /audit" in your report and do not fix it here.

## Commit and push (the end of /build)

Only once implementation is complete and the checks above have run
(with every failure either fixed and re-verified, or honestly reported
as skipped/blocked/pre-existing):

1. Stage the intended files **explicitly by path** (`git add <paths>`) —
   never `git add .` / `-A` blindly. Nothing unrelated (`.env`, secrets,
   generated junk, stray files) may be staged; if such files are present
   in the tree, stop and report them before committing. The check fixes
   above belong in this same commit.
2. Review `git diff --cached` once before committing; confirm nothing
   unintended is staged.
3. Create **one commit** with a conventional subject matching repo
   history, e.g. `feat(auth): add refresh token rotation` or
   `fix(tasks): reject empty patch`. Derive type/scope and wording from
   the prompt and the actual diff.
4. Push the branch to the remote: `git push -u origin <branch>`.
   - Resuming an interrupted attempt whose branch was already pushed:
     push normally (no `-u` needed) — fast-forward only.
   - If the push is rejected (non-fast-forward, protected branch, auth),
     STOP and report the exact error and the local commit SHA. **Never
     force-push.**
5. Do not open a pull request and do not merge.

## Hard boundaries for /build

- **Commit and push the feature branch** as described above. Never
  commit directly to `main`, never force-push, and never open a PR or
  merge.
- The commit contains only this prompt's work (plus the check fixes
  above). If `docs/PROGRESS.md` is updated, record the work as
  *implemented* only — never tested, demonstrated, or signed off,
  unless the checks you actually ran green in this session are the
  evidence for "tested" (and then say exactly which checks ran).

## Final report

Summarize exactly:

- Branch created (or reused), the branch it was based on, the commit
  subject + short SHA, and confirmation that the branch was pushed to
  the remote (or the exact push error if it was rejected).
- Files changed, and what each change does, in plain English.
- Table of every check run: command, result (pass / failed-then-fixed /
  skipped / blocked, with test counts where relevant), and the files
  changed to fix any failure and why each fix was needed.
- Assumptions / creative liberties taken (or "none").
- Anything in the prompt left undone, and why.
- Bugs noticed but deliberately left for `/audit`.
- State explicitly whether the branch passes every applicable check.
  Only say "passes" when every applicable check actually ran green in
  this session; if the PostgreSQL suites were skipped for lack of a
  local database, say so plainly.
- Next step for the user: `/audit`.

Stop after this report. Do not move on to auditing or shipping
(PR/merge) on your own.

## Your specific instructions

Everything below is the task prompt supplied with `/build` (typically
written with ChatGPT). Implement it exactly as specified above. If it
is empty, stop and ask the user to supply the instructions to
implement — do not invent a task.

$ARGUMENTS
