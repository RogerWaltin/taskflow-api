---
description: Audit latest TaskFlow work — review + manual endpoint tests (report only)
agent: build
---

# /audit — Stage 2 of 2: independent review, report only

You are in Stage 2 of the user's workflow:
`/build` → `/audit`. (`/build` already ran the CI checks and fixed
any failures before pushing.) Your job is to hunt for
bugs, oversights, and curriculum violations in the latest work, and
**report** them ranked by severity. The user reads the report and
decides which findings get fixed. **You fix nothing.**

## Hard rule: do not modify the code

- Do not edit any source, test, config, or doc file.
- Do not commit, `git add`, push, open PRs, or merge.
- Running the app, building artifacts, and sending HTTP requests are
  allowed (that is verification, not modification). Temp files belong
  outside the repo or in your scratch/temp space; any data you create
  in a test database is test data — clean it up if practical and say
  what you left behind.
- If the user later approves fixes from your report, that is a
  separate instruction — never pre-empt it.

## 1. Understand the context

Read first:

- `AGENTS.md`
- `docs/PROGRESS.md` (current phase/checkpoint)
- The relevant section of `docs/TASKFLOW-CURRICULUM.md` (PDF only for
  targeted verification of exact wording)

Determine what is under audit: the current branch's work — uncommitted
changes (`git status`, `git diff`) plus, if already committed, the
branch's commits versus `main` (`git diff main...HEAD`). If no
checkpoint/work can be identified, say so and audit the changes that
do exist.

## 2. Static review

Review the actual changed code (not just the diff hunks — read the
surrounding files for context) for:

1. Bugs and edge cases: null/undefined paths, boundary values,
   race/concurrency issues, error paths, transaction/rollback gaps.
2. Security-relevant oversights: missing auth/authorization guards,
   tenant scoping (`organizationId`) on every repository operation,
   trusting client-supplied identity, missing validation at the
   boundary, sensitive/internal fields leaking into responses.
3. NestJS/TypeScript correctness and architecture: layering
   (controller → service → repository abstraction), DI wiring,
   DTO/mapper discipline, no blind spreading of request bodies into
   domain objects.
4. Curriculum compliance: map the implementation against the relevant
   requirement/acceptance-criterion IDs (G, C, AC, V). For each, state
   satisfied / unsatisfied / not verifiable, with evidence. Passing
   tests are not automatic proof of compliance.
5. Test adequacy: do the new/changed tests actually cover the new
   behaviour, including failure and edge cases — or only happy paths?
6. Cross-feature side effects: project deletion vs tasks, org scoping,
   cascade effects in other modules.

## 3. Manual endpoint testing

If the work adds or changes HTTP endpoints, exercise them for real:

1. Start the app (built artifact or dev server) against a **test**
   database — never destructive operations against the main/dev
   database. If the app needs PostgreSQL (`DATABASE_URL`,
   `compose.yaml`, host port `5433`), bring it up; if the environment
   cannot run the app, state "manual endpoint testing not performed"
   with the reason, and base findings on static review only. Never
   claim manual verification that did not happen.
2. Seed or create disposable test data (unique org/users/projects per
   run; reuse the project's seed scripts only against a test DB).
   Authenticate the way the endpoints actually require (e.g. bearer
   token, `X-Org-Id` header) — including testing the no-auth case.
3. Send requests covering, as applicable to the changed endpoints:
   - Happy paths (create/read/update/delete, list + pagination).
   - Missing/invalid/expired credentials → expect rejection.
   - Cross-organization access (org A's resource via org B's context)
     → expect not-found/forbidden, never the other org's data.
   - Invalid bodies: missing required fields, wrong types, invalid
     enum/UUID values, empty patch, nulls in non-nullable fields.
   - Boundary values: limits at/above max, page past the end, empty
     result sets, duplicate/conflicting creates, replayed requests
     where idempotency matters.
   - Wrong-method / unknown-route behaviour if cheap to check.
4. Record for each surprise: request, response status + body, expected
   behaviour, actual behaviour. That record is your evidence.

Stop any server you started when finished.

## 4. Report

Group findings by severity:

- **Critical** — data loss/corruption, security/tenant-isolation
  breach, broken core flow, crash on normal input.
- **Important** — wrong behaviour on plausible input, missing required
  validation/auth, curriculum requirement violated, untested risky path.
- **Minor** — style/consistency, small robustness or clarity issues,
  nice-to-have test coverage.

For every finding give:

- Severity, title, and `file:line` (or the HTTP request/response pair).
- What is wrong, and the evidence (code path, or reproduction steps
  with actual vs expected output).
- Why it matters (user impact, curriculum/AC affected).
- A suggested correction — described, **not applied**.

Keep three buckets strictly separate:

1. **Confirmed findings** — evidenced bugs/violations.
2. **Suspicions / unverified** — plausible but not proven; say what
   would confirm or clear them.
3. **Not verified** — anything you could not check (no DB, no server,
   ambiguous requirement), listed honestly.

Finish with:

- A short overall verdict: is this safe to ship/merge as-is, safe
  after fixing Critical/Important items, or not safe — and why.
- A decision checklist for the user: each Critical/Important finding
  numbered, so they can reply e.g. "fix 1 and 3, ignore 2".
- Explicitly state that nothing was modified.

## Optional focus

If the user supplied an argument with `/audit`, treat it as extra
focus (a named endpoint, concern, or suspect area) in addition to —
not instead of — the sections above, unless they clearly ask for that
focus only.

$ARGUMENTS
