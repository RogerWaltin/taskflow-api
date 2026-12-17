---
description: Commit, push, PR, merge to main, then clean up local branch
agent: build
---

# /commit — Stage 4 of 4: ship it

You are in Stage 4 of the user's workflow:
`/build` → `/test` → `/audit` → `/commit`. Invoking this command is
the user's explicit instruction to ship the current branch: commit →
push → pull request → merge into `main` → delete the remote branch →
switch to `main` locally → pull → delete the local branch.

This overrides the usual "do not commit/push/PR unless asked" rule in
`AGENTS.md` §7 — for this command, the user *has* asked. It does not
override any safety gate below.

## Resolve the gh CLI

Use `gh` if it is on PATH. Otherwise use the full path
`"$env:ProgramFiles\GitHub CLI\gh.exe"` (PowerShell). If neither
works, or `gh auth status` shows no logged-in account, STOP before
pushing and report the exact blocker. Never ask the user to paste a
GitHub token into the chat.

## Preconditions — stop if any fail

1. You must be on a feature branch, **not** `main`. If you are on
   `main`, stop and report — never commit directly to `main`.
2. `git status` / `git diff --stat`: every change must belong to this
   checkpoint's work. If unrelated or stray files are present (above
   all `.env`, secrets, or generated junk), stop and list them for the
   user instead of sweeping them in.
3. Identify the branch name; you will need it for every step below.

## Gate: re-run the checks before committing

Run the same checks as `/test` (mirroring `.github/workflows/ci.yml`):
`npm run format:check`, `npm run lint`, `npm run type-check`,
`npm run build`, `npm test -- --no-file-parallelism`, and
`npm run test:e2e -- --no-file-parallelism` (with a local
`DATABASE_TEST_URL` test database if available, as in `/test`).

- Minor check failures (format/lint/type): fix minimally, re-run, and
  continue — same rules as `/test` (never weaken checks).
- Functional failures, failing tests, or anything needing a user
  decision: STOP. Do not commit. Report exactly what failed; the user
  can fix via `/test` or `/build` and run `/commit` again.
- Skipped-because-no-database suites: state that plainly in the PR
  body. Hosted CI on the PR is the backstop, and step 6 below waits
  for it before merging.

## Commit

1. Stage the intended files **explicitly by path** (`git add <paths>`)
   — never `git add .` / `-A` blindly.
2. Review `git diff --cached` once before committing; confirm nothing
   unintended (secrets, `.env`, unrelated edits) is staged.
3. One commit, conventional subject matching repo history, e.g.
   `feat(auth): add refresh token rotation` or
   `fix(tasks): reject empty patch`. Derive type/scope from the diff.
4. If `docs/PROGRESS.md` changes are part of this work, they were
   updated truthfully in earlier stages (implemented/tested as
   evidenced — never signed-off/viva-passed by you). Commit it with
   the rest; do not edit it here to claim more than the evidence shows.

## Push

`git push -u origin <branch>`

If the push is rejected (non-fast-forward, protected branch, auth),
STOP and report the exact error. Never force-push.

## Pull request

1. First check for an existing PR for this branch
   (`gh pr view <branch>` / `gh pr list --head <branch>`). If one
   exists, update/reuse it — never open a duplicate.
2. Otherwise create it:

   `gh pr create --base main --head <branch> --title "<same conventional subject>" --body-file <tempfile>`

   Write the body to a temp file **outside the repo** (so it is never
   committed) and fill **every section** of
   `.github/pull_request_template.md` with real content:

   - **What changed?** — files/areas changed, plain English.
   - **Why?** — the problem/requirement driving this work.
   - **How was it verified?** — the exact commands run in the gate
     above and their actual results (counts, skips, hosted-CI pending).
   - **Trade-off considered** — the real alternative considered during
     `/build`/`/audit` and why it was rejected. If none was formally
     considered, say so honestly (e.g. "No separate alternative was
     adopted; chose the smallest change following the existing
     repository pattern") — do not invent a fake trade-off.
   - **Requirements addressed** — concrete curriculum requirement IDs
     (G/C/AC/V) and the checkpoint, from `docs/PROGRESS.md` /
     `docs/TASKFLOW-CURRICULUM.md`.

   If the user supplied an argument with `/commit` (e.g. a trade-off
   note or PR-title hint), use it in the relevant section.

## Wait for CI, then merge

1. Watch the PR checks: `gh pr checks <branch> --watch` (CI is defined
   in `.github/workflows/ci.yml`).
2. If checks fail: fetch the failure details
   (`gh run view <run-id> --log-failed` or `gh pr checks --json ...`),
   STOP — do not merge. Report the failing step and log excerpt. The
   branch stays on the remote so fixes can be pushed with a follow-up
   `/commit`. Never merge a red PR, never bypass checks.
3. If there are merge conflicts with `main`: STOP and report. Do not
   resolve conflicts by guessing; that goes back to the user.
4. When all checks are green: merge with a merge commit (matching
   repo history):

   `gh pr merge <branch> --merge`

   (Do not pass `--delete-branch` here — the explicit cleanup steps
   below handle deletion so each step is verifiable.)
5. Verify: `gh pr view <branch> --json state,mergedAt` shows `MERGED`.

## Cleanup, in this exact order

1. Delete the remote branch: `git push origin --delete <branch>`
2. Switch locally to `main`: `git checkout main`
3. Pull the latest: `git pull --ff-only origin main`
   (then `git fetch --prune` so stale remote-tracking refs disappear)
4. Delete the local feature branch: `git branch -d <branch>`
   The `-d` (safe) form must succeed because the merge commit is now
   on `main`. If `-d` refuses, STOP and report — never use `-D`
   force-delete without the user's explicit say-so.
5. Verify final state: current branch is `main`, `git status` is
   clean (or list any leftovers), local branch gone, remote branch gone.

## Final report

- Branch name, commit subject + short SHA.
- PR number and URL, merge-commit SHA, CI result.
- Confirmation of each cleanup step (remote branch deleted, on `main`,
  pulled latest, local branch deleted).
- Anything not done or left over, stated plainly.

Stop after reporting. Do not start new work.

## Optional argument

Anything typed after `/commit` is a hint for this run (e.g. a
trade-off to record in the PR, or a preferred commit/PR title).
Otherwise derive everything from the diff and earlier stages.

$ARGUMENTS
