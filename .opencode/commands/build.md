---
description: Create a local TaskFlow branch and implement instructions (uncommitted)
agent: build
---

# /build — Stage 1 of 4: branch + implement

You are in Stage 1 of the user's workflow:
`/build` → `/test` → `/audit` → `/commit`. This command is **branch and
implement only**. Testing belongs to `/test`, review to `/audit`, and
commit/push/PR/merge to `/commit`. Do not do their jobs here.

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

## Create the branch (local only)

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

## Hard boundaries for /build

- **Do NOT commit.** Do not `git add`, commit, push, open a PR, or merge.
  Leave every change uncommitted in the working tree so the user can
  review it in their editor's Source Control / uncommitted-changes view.
- Do **NOT** run the full check suite (`/test` is the next stage). Fix
  only an immediate, obvious breakage you notice while writing code;
  do not present the work as tested.
- Do not create the branch on the remote — local branch only.

## Final report

Summarize exactly:

- Branch created (or reused) and the branch it was based on.
- Files changed, and what each change does, in plain English.
- Assumptions / creative liberties taken (or "none").
- Anything in the prompt left undone, and why.
- State explicitly: **changes are uncommitted** and **not tested yet**.
- Next step for the user: review the uncommitted changes, then `/test`.

Stop after this report. Do not move on to testing, auditing, or
committing on your own.

## Your specific instructions

Everything below is the task prompt supplied with `/build` (typically
written with ChatGPT). Implement it exactly as specified above. If it
is empty, stop and ask the user to supply the instructions to
implement — do not invent a task.

$ARGUMENTS
