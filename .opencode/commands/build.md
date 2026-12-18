---
description: Branch from main, implement instructions, then commit and push the feature branch
agent: build
---

# /build — Stage 1 of 4: branch + implement + commit + push

You are in Stage 1 of the user's workflow:
`/build` → `/test` → `/audit` → `/commit`. This command **branches from
`main`, implements the prompt, commits the work, and pushes the feature
branch to the remote**. The code is on the remote branch when you finish,
but no pull request exists yet. Testing belongs to `/test`, review to
`/audit`, and PR/CI-wait/merge/cleanup to `/commit`. Do not do their
jobs here.

## Before editing

1. Read `AGENTS.md`, the relevant part of `docs/PROGRESS.md`, and the
   relevant curriculum section in `docs/TASKFLOW-CURRICULUM.md`.
2. Inspect the prompt below in full before touching any file.
3. Check `git status` and the current branch.
   - Preserve all existing user changes. If there are unrelated
     uncommitted changes, stop and report them — do not sweep them into
     this work, and do not discard them.
   - If you are already on a non-`main` feature branch with uncommitted
     work from an interrupted attempt at this same task, continue on
     that branch. Do not create a second branch for the same task.
4. Determine the branch name:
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

## Commit and push (the end of /build)

Once implementation is complete — and only then:

1. Stage the intended files **explicitly by path** (`git add <paths>`) —
   never `git add .` / `-A` blindly. Nothing unrelated (`.env`, secrets,
   generated junk, stray files) may be staged; if such files are present
   in the tree, stop and report them before committing.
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
5. Do not open a pull request and do not merge. That is `/commit`.

Committing before `/test` is intentional in this workflow: the branch
exists on the remote early, and any fixes made by later stages
(`/test` repairs, approved `/audit` fixes) are synced by `/commit` as
follow-up commits before the PR is opened.

## Hard boundaries for /build

- **Commit and push the feature branch** as described above. Never
  commit directly to `main`, never force-push, and never open a PR or
  merge — PR/merge/cleanup belong to `/commit`.
- Do **NOT** run the full check suite (`/test` is the next stage). Fix
  only an immediate, obvious breakage you notice while writing code;
  do not present the work as tested just because it is committed and
  pushed.
- The commit contains only this prompt's work. If `docs/PROGRESS.md` is
  updated, record the work as *implemented* only — never tested,
  demonstrated, or signed off (that evidence comes later).

## Final report

Summarize exactly:

- Branch created (or reused), the branch it was based on, the commit
  subject + short SHA, and confirmation that the branch was pushed to
  the remote (or the exact push error if it was rejected).
- Files changed, and what each change does, in plain English.
- Assumptions / creative liberties taken (or "none").
- Anything in the prompt left undone, and why.
- State explicitly: the work is **committed and pushed, but not tested
  yet** and no pull request exists yet.
- Next step for the user: review the pushed branch if desired, then
  `/test`.

Stop after this report. Do not move on to testing, auditing, or
shipping (PR/merge) on your own.

## Your specific instructions

Everything below is the task prompt supplied with `/build` (typically
written with ChatGPT). Implement it exactly as specified above. If it
is empty, stop and ask the user to supply the instructions to
implement — do not invent a task.

$ARGUMENTS
