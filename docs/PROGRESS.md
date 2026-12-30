# TaskFlow Learning Progress

> This file records the learner's actual progress. Update it after every completed implementation checkpoint and after verification. Do not mark work complete based only on code being written.
>
> **Source of truth for requirements:** `docs/TASKFLOW-CURRICULUM.pdf`. See `docs/TASKFLOW-CURRICULUM.md` for a navigation summary.

Last reviewed: 2026-12-23

## Current position

- **Current phase:** Phase 6 — Caching, domain events and background jobs.
- **Current working unit:** Phase 6 remaining checkpoints (3 cache resilience, 6 workers/idempotency, 7 distributed rate limiting), implemented and locally tested on local-only branch `phase-6/checkpoints-3-6-7-remaining` (branched from `main` at the Checkpoint 5 merge PR #24, commit `9e258fd`; nothing pushed); not demonstrated or signed off. Phase 5 implementation is merged into `main` (PRs #20–#21) and recorded as not signed off in its checkpoint section below.
- **Current status:** Phase 4 Checkpoints 1–7 are merged into `main` (PRs #14–#19; final merge commit `c4c9562`). The final verification report records AC4.1–AC4.11 as demonstrated. The final merge's GitHub Actions CI run #81 completed successfully. The full local verification recorded 347 unit/integration tests and 74 E2E tests passing with PostgreSQL enabled, alongside format, lint, type-check, build, and diff checks. At the learner's explicit direction, Phase 4 is considered **signed off** and Phase 5 is the next phase. The learner will complete the Phase 4 viva with their mentor at their own timing; this is deferred and is not a blocker to proceeding. Phase 3 remains separately recorded as not formally signed off; the learner previously authorized progression to Phase 4 without retroactively signing off Phase 3.
- **Current focus:** Study and understand the completed Phase 4 implementation, architecture, security decisions, and trade-offs before starting new Phase 5 implementation.
- **Next action:** Phase 4 revision with ChatGPT, then Phase 5 kickoff — structured logging, correlation IDs, error envelope, interceptors, and exception handling.

## Status definitions

- **Not started:** No implementation work has been reported.
- **In progress:** Work has begun but the checkpoint/lab is not yet verified complete.
- **Implemented:** Code has been written, but tests or demonstration may still be outstanding.
- **Tested:** The relevant tests/checks were run and passed. Record which commands or evidence support this.
- **Demonstrated:** The relevant curriculum acceptance criterion has been exercised and evidence recorded.
- **Viva passed:** The learner has answered the relevant viva questions to the curriculum's required standard.
- **Signed off:** The learner has explicitly declared the phase complete after reviewing the available evidence and deciding to proceed. Record any deferred viva separately; do not claim a viva was passed unless it was actually completed. For Phase 4, the learner has explicitly chosen to defer the mentor viva while treating the phase as signed off.

Do not collapse these states into a single "done" label.

## Phase and lab status

| Phase / working unit                                                | Status                                                                                                         | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 1 — Architecture, modules, controllers, services, DI and REST | Temporarily authorized to proceed                                                                              | The learner reports mentor approval to proceed to Phase 3 while deferring outstanding Phase 1 evidence for later. This is a progression waiver, not formal curriculum sign-off.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Phase 2 — Lab 1: fail-fast configuration                            | Completed (learner-reported)                                                                                   | The learner reported completing Phase 2 Lab 1. The 2026-12-01 gate review added a boot-drill runbook and partially exercised invalid-environment startup; valid-process boot evidence remains outstanding.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Phase 2 — Lab 2: DTOs and boundary validation                       | Completed (learner-reported)                                                                                   | On 2026-11-26, the learner reported finishing Lab 2. The scope is recorded below. Exact test/check commands and criterion-by-criterion demonstration evidence were not supplied in this progress update; this does not imply Phase 2 sign-off.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Phase 2 — Lab 3: update and response DTOs                           | Implemented and tested                                                                                         | Parts 1–5 implemented and tested: update/response DTOs, explicit mappers, paginated list responses, and updated HTTP examples. Formal Lab 3 acceptance review and Phase 2 sign-off remain.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Phase 2 — Lab 4: query validation                                   | Implemented and tested                                                                                         | Parts 1–4 implemented; query scenarios manually exercised and unit/E2E regressions pass. Phase 2-wide acceptance review and sign-off remain.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Phase 2 — Lab 5: custom pipes                                       | Implemented and tested                                                                                         | Parts 1–4 implemented; endpoint integration, repeated-parameter rejection, allow-listed sorting, unit/E2E regressions and final checks verified. Phase 2-wide acceptance and sign-off remain.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Phase 3 — PostgreSQL persistence and data modeling                  | In progress — Labs 1–3 and transaction checkpoint implemented and tested; acceptance criteria not demonstrated | Lab 1 adds Compose PostgreSQL, `DATABASE_URL` validation, a Nest-managed TypeORM connection, and shutdown handling. Lab 2 adds the schema, forward-only migration, constraints, indexes, and seed data, plus audit fixes for UUID defaults, ordering, test safety, and coverage. Lab 3 binds project/task repositories to PostgreSQL through the existing abstractions, makes task persistence asynchronous, and adds opt-in real-database repository and HTTP regression suites; fast unit/E2E tests keep in-memory repository overrides. Checkpoint 1 adds a narrow `UnitOfWork` transaction boundary, pessimistic project-row locking, atomic task-number allocation, atomic project deletion, and concurrency/rollback coverage. TypeORM was selected by the learner, but mentor approval required by the curriculum remains undocumented. Use forward-only migrations with equivalent tables, constraints, and indexes; never use synchronize. Keyset pagination and bulk task creation are implemented; AC3.4 execution, N+1 query-count capture, EXPLAIN/index capture, and full acceptance demonstration remain outstanding. |
| Phase 4 — Authentication and authorization                          | **Signed off (learner-directed)** | Checkpoints 1–7 merged into `main`; AC4.1–AC4.11 demonstrated in `docs/phase4-final-verification.md`; final merge PR #19 (`c4c9562`) and hosted CI run #81 passed. The learner has explicitly declared Phase 4 signed off. Mentor viva is deferred to the learner's own timing and is not blocking progression to Phase 5. |
| Phase 5 — Observability and error handling                          | **Next — not started**                                                                                         | Phase 4 is signed off by the learner. Begin Phase 5 only after the learner has finished studying/revising Phase 4 and explicitly starts the Phase 5 kickoff.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Phase 6 — Caching, domain events and background jobs | In progress — Checkpoints 1–7 implemented and locally tested (3, 6, 7 on the remaining-work branch); not demonstrated | Remaining work adds cache resilience (jitter, single-flight, fail-open), BullMQ worker + fake email + PostgreSQL idempotency log, and Redis-backed distributed rate limiting, with phase-wide verification run. Phase 6 is not signed off (viva outstanding); Phase 5 remains not signed off. |
| Phase 7 — Automated testing and production readiness                | Not started                                                                                                    | Depends on Phase 6 sign-off. Resolve the curriculum's Jest examples vs repository's current Vitest setup at kickoff.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

## Completed working unit — Phase 2 Lab 2

### Scope reported complete by the learner

- Create and use `CreateProjectDto`.
- Create and use `CreateTaskDto`.
- Ensure project creation and task creation controllers use the correct DTOs.
- Ensure invalid request input is rejected at the application boundary and does not reach service methods.
- Remove hand-written request validation from controllers/services where the Phase 2 requirements require DTO/pipe validation.
- Ensure global validation configuration is installed exactly once through `configureApp(app)` and reused by application bootstrap and tests.

### Verification record

The learner reported Lab 2 as finished on 2026-11-26. This progress update records that learner-reported completion; it does not independently record the exact test commands/results or mark individual curriculum acceptance criteria as demonstrated. Add specific verification evidence if it is reviewed later. Phase 2 remains in progress until its phase-wide acceptance criteria, CI, viva, and learner sign-off are complete.

## Current checkpoint — Phase 2 Lab 3 Parts 1–5

### Implemented

- `UpdateProjectDto` is derived using `PartialType(OmitType(CreateProjectDto, ['key']))`; update-only `status` validation is added separately.
- `UpdateTaskDto` is derived using `PartialType(CreateTaskDto)`; update-only `status` validation is added separately.
- Existing project/task controllers already accepted these update DTOs, so no controller changes were needed.
- Preserved the empty-patch constraint and nullable `assigneeId` / `dueDate` behavior.
- Fixed `AtLeastOneField` to read its nested field-list constraint correctly. Without this, the custom validator reports an error for valid patches.
- Reset the inherited create-time task priority default in `UpdateTaskDto`; otherwise `PartialType` initializes omitted PATCH priority to `MEDIUM`, making an empty patch appear non-empty.
- Configured the mapped types to validate `null` values rather than treating them as omitted; explicitly nullable fields retain their `@IsOptional()` null behavior. Update-only `status` likewise rejects `null`.
- Added `URGENT` to the shared create-task priority allow-list, preserving the prior update behavior while keeping create and update validation derived from the same DTO rules.
- Added focused DTO validation specs for valid partial updates, immutable project key, invalid status/priority/assignee UUID, empty patches, and nullable task fields.
- Updated E2E app setup to use `configureApp(app)` with the default body parser disabled, so HTTP tests exercise the same global validation as the application.
- Updated existing E2E fixtures to conform to DTO contracts (project-key length, assignee UUIDs, and timezone-qualified date values) and added HTTP coverage for rejecting a null task title.
- Added explicit `ProjectResponseDto` and `TaskResponseDto` public response shapes rather than deriving API contracts from entity types.
- Kept project mapping explicit and extracted task mapping into `tasks.mapper.ts`, which selects every public field without spreading the entity.
- Updated services and controller return types to use the response DTOs; internal project/task reads used for business logic still use entity types.
- Added mapper tests that verify exact public fields and prove internal fields (including an unexpected task entity field) are not copied into responses.
- Added explicit query-string number conversion/positive-integer validation to both project and task list DTOs; the pagination boundary pipe supplies `page=1` and the configured `DEFAULT_PAGE_SIZE`.
- Added `PaginationOptionsPipe` to both list endpoints to enforce configured `MAX_PAGE_SIZE` (including the default maximum of 100), while retaining DTO validation and filter fields.
- Updated repository contracts and in-memory implementations to filter/sort, calculate total matching records, then slice the requested page while retaining organization scoping.
- Updated list services and controllers to return `{ data, meta }`, with `totalPages` derived from `total / limit`; past-end and no-result pages remain successful empty responses.
- Added pagination helper, DTO, repository, service/controller, and E2E coverage for page boundaries, invalid query values, filtering, and empty results.
- Updated `docs/http/phase1.http` to show paginated project/task list requests and response examples, public response fields, and request values that satisfy current DTO validation.

### Verification

- Focused DTO specs: passed during Parts 1–2 work; mapper and service specs passed (59 tests) during Part 3 implementation.
- `npm test`: passed after Parts 4–5 (159 tests across 15 files).
- `npm run test:e2e`: passed after Parts 4–5 (12 tests across 4 files), including 57-result page scenarios for both resource lists.
- `npm run type-check`: passed.
- `npm run lint`: passed.
- `npm run build`: passed.
- Previous E2E run before audit follow-up: failed because test apps omitted `configureApp(app)`. Follow-up fixed the setup and test fixtures.
- Focused Prettier check for the new pagination helpers, query DTOs, and pagination E2E test: passed.
- `npm run format:check`: failed because 19 existing source/test files remain unformatted, including legacy files changed for this work. They were not reformatted wholesale to avoid unrelated formatting churn.
- `git diff --check`: passed.
- Audit correction (2026-11-27): introduced `PaginationOptionsPipe` to apply configured page defaults and maximums to project/task list queries. Focused verification is recorded below.
- `npm install @nestjs/mapped-types` reported engine warnings because the environment is Node 24.14.0 while some existing Nest tooling dependencies require Node 24.15.0 or newer; install completed.
Audit follow-up (2026-11-27): added regression coverage for null non-nullable fields, preserved `URGENT` priority through the shared create/update allow-list, and configured E2E apps through `configureApp(app)`.

Part 3 (2026-11-27): introduced explicit public response DTO shapes and field-by-field mappers for projects and tasks. Service/controller response types and mapper tests were updated. At that point, standardized pagination and HTTP examples remained; Parts 4–5 below record their completion.

Parts 4–5 (2026-11-27): added validated pagination query parameters and standard `{ data, meta }` list responses; verified page 1–4 and zero-result behavior for projects and tasks; updated `docs/http/phase1.http`. Parts 1–5 are implemented and tested. Formal Lab 3 acceptance review and Phase 2 sign-off remain outstanding.

Pagination audit correction (2026-11-27): project and task list queries now use configured `DEFAULT_PAGE_SIZE` and reject values above `MAX_PAGE_SIZE`. DTO defaults are intentionally left unset so configuration is applied at the request boundary. Stale historical Part 3 wording corrected. Verified with focused unit tests (37 passed), focused pagination E2E tests (2 passed), `npm run type-check`, `npm run lint`, and `npm run build`. Prettier formatting was applied to the new pipe and this progress file.

## Checkpoint — Phase 2 Lab 4 Parts 1–2

### Implemented

- Extended the existing project list DTO with the `name`, `key`, and `createdAt` sort-field allow-list and the `-createdAt` default. Project pagination/default/max validation remains in place.
- Extended the task list DTO with comma-separated status and priority validation, UUID validation for `assigneeId`, strict boolean conversion/validation for `unassigned`, and rejection of `unassigned=true` combined with `assigneeId`.
- Added task repository filtering for multiple statuses/priorities and assigned/unassigned state while retaining organization and project scoping.
- Added the specified task sort-field allow-list and `-number` default. Actual user-selected ordering and multi-field parsing are intentionally deferred to Part 3.

### Verification

- Manual HTTP checks passed for multi-status/priority filters, assignee and unassigned filters, invalid project page/limit/sort, invalid task boolean/UUID/enum, and conflicting task filters.
- `npm test`: passed (162 tests across 16 files).
- `npm run test:e2e`: passed (12 tests across 4 files).
- `npm run type-check`, `npm run lint`, `npm run build`, and focused Prettier check: passed.
- Automated acceptance-specific coverage and HTTP examples are not yet recorded; the learner plans to address the complete testing work later. Actual sorting is not implemented in this checkpoint.

## Phase sign-off record

| Phase   | Acceptance criteria demonstrated                                                                              | CI green                                                                                                          | Viva passed                                                        | Learner sign-off                                           |
| ------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------- |
| Phase 1 | Not recorded                                                                                                  | Not recorded                                                                                                      | Not recorded                                                       | Temporarily authorized to proceed; formal sign-off pending |
| Phase 2 | In progress; AC2.7 mapping remains partial                                                                    | Local checks passed 2026-12-01; learner reports hosted CI green after commit 43c1d83 (not independently verified) | Mentor viva waiver reported by learner 2026-12-01; viva not passed | Temporarily authorized to proceed; formal sign-off pending |
| Phase 3 | In progress; Labs 1–3 and transaction checkpoint implemented and tested, but AC3.1–AC3.9 are not demonstrated | Local checks passed 2026-12-04; hosted CI not recorded                                                            | —                                                                  | —                                                          |
| Phase 4 | AC4.1–AC4.11 demonstrated (see `docs/phase4-final-verification.md`)                                           | Hosted CI run #81 passed (final merge)                                                                            | Deferred to learner's own timing (not passed)                      | Signed off at learner's explicit direction                 |
| Phase 5 | Implemented and locally tested; criteria evidence in progress on `phase5-observability` (not demonstrated)    | Not yet run on PR                                                                                                 | Not taken                                                          | —                                                          |
| Phase 6 | Checkpoints 1–7 implemented and locally tested (2026-12-29); criteria evidence recorded in checkpoint sections, not demonstrated | — | — | — |
| Phase 7 | Not started                                                                                                   | —                                                                                                                 | —                                                                  | —                                                          |

### Temporary progression authorization

On 2026-12-01, the learner reported that their mentor approved moving on to Phase 3 and asked that Phases 1 and 2 be treated as temporarily signed off so outstanding work can be revisited later. Record this as a **mentor-authorized progression waiver for both phases**, not as evidence that acceptance criteria, CI, or vivas were formally completed. Phase 1's acceptance evidence and sign-off details remain unrecorded. Phase 2's AC2.7 scenario mapping remains partial; hosted CI is learner-reported, and the viva was waived rather than passed. Revisit these items later as agreed with the mentor.

## Progress log

- **2026-11-26:** Set up the TaskFlow project instructions to require phase kickoff planning, conceptual discussion, feature-sized checkpoints, checkpoint review pauses, and evidence-based progress updates.
- **2026-11-26:** Recorded Phase 2 Lab 2 as completed (learner-reported). Formal Phase 2 sign-off remains outstanding; exact test/check evidence was not added in this update.
- **2026-11-26:** Implemented and verified Phase 2 Lab 3 Parts 1–2 (mapped update DTOs); Parts 3–5 remain.
- **2026-11-26:** Formal Phase 1 sign-off remains unverified.
- **2026-11-27:** Addressed the Lab 3 Parts 1–2 audit findings: null rejection for non-nullable update fields, consistent `URGENT` task priority validation, and E2E setup through `configureApp(app)`. Updated DTO and HTTP tests pass.
- **2026-11-27:** Implemented and verified Lab 3 Part 3: explicit project/task response DTOs, allow-list mappers, and typed service/controller response contracts.
- **2026-11-27:** Implemented and verified Lab 3 Parts 4–5: paginated project/task lists, pagination validation and metadata, E2E boundary scenarios, and updated HTTP examples.
- **2026-11-27:** Implemented and manually exercised Lab 4 Parts 1–2: project/task query DTO validation, CSV task filters, assignee/unassigned filters, and query conflicts. Lab 4 Parts 3–4 remain.
- **2026-11-27:** Implemented and verified Lab 4 Part 3: allow-listed project/task sort parsing, multiple sort fields, descending order, rejection of duplicate/empty/unsupported/over-three terms, and in-memory repository ordering. Part 4 remains.
- **2026-11-30:** Implemented and manually verified Lab 4 Part 4: added `docs/http/phase2.http` and exercised project/task pagination, filtering, sorting, and invalid/conflicting query cases. Unit/E2E regressions, type-check, lint, build, and diff checks passed.
- **2026-11-30:** Implemented and tested Lab 5 Part 1: unsupported sort errors now include the endpoint's allowed fields. The pipe remains independent of feature modules.
- **2026-11-30:** Implemented and tested Lab 5 Part 2: added a reusable CSV enum pipe that validates values, rejects repeated parameters/non-strings, and deduplicates with a `Set`.
- **2026-11-30:** Implemented and verified Lab 5 Parts 3–4: connected CSV pipes to project/task filters, retained sorting pipes at both list endpoints, removed duplicated CSV parsing from DTOs, added integration coverage and HTTP examples, and ran unit/E2E/static checks. Phase 2-wide acceptance and sign-off remain.
- **2026-12-01:** Phase 2 gate-review follow-up: added missing DTO/body edge-case requests to `docs/http/phase2.http` and documented environment boot and oversized-body drills in `docs/http/phase2-config-drills.md`. Set the JSON parser limit explicitly to 256 KiB and added a 413 E2E regression test. Formatted the previously failing source/test files; `npm run format:check` now passes.
- **2026-12-01:** Added Phase 2 acceptance/regression E2E coverage in `test/acceptance-regression.e2e-spec.ts`; full local unit/E2E, type-check, lint, build, format, and diff checks passed. Added the mentor-reported temporary progression authorization for Phases 1–2; formal curriculum sign-off and deferred evidence remain explicitly pending.
- **2026-12-01:** Began Phase 3 kickoff planning under the learner-reported mentor progression waiver. At that point, no Phase 3 application implementation had started.
- **Phase 3 ORM decision:** The learner selected TypeORM and repeated that it can be used, so Lab 1 proceeded with TypeORM on that instruction. The source curriculum specifies Prisma and permits TypeORM only with mentor approval at kickoff; that approval remains undocumented in the repository and is still an open compliance item, not a recorded approval.
- **2026-12-01:** Implemented and tested Phase 3 Lab 1. Added Compose PostgreSQL, required and redacted `DATABASE_URL` validation, a Nest-managed TypeORM `DataSource` with `synchronize: false`, shutdown hooks, test isolation, and an opt-in real-database lifecycle test. Verified Compose health, a real connect/query/disconnect cycle, compiled app boot with an HTTP 200 response, unit/E2E suites, type-check, lint, build, formatting, and diff checks. Project/task persistence, schema, migrations, and seed data remain for later labs.
- **2026-12-01 verification:** `npm run lint`, `npm run type-check`, `npm run build`, `npm test` (181 tests), `npm run test:e2e` (13 tests), `npm run format:check`, and `git diff --check` passed. `git grep -n "process.env" -- src` returned no matches. Invalid startup drills were run with `PORT=abc`, `PORT=abc` plus `MAX_PAGE_SIZE=0`, and `DEFAULT_PAGE_SIZE=50` plus `MAX_PAGE_SIZE=10`; Nest reported the configuration errors and that the application exited with code 1 before listening. The Nest watch wrapper remained in watch mode until stopped, so parent-process termination and a standalone valid-environment server boot were not independently demonstrated.
- **2026-12-01 gate-review continuation:** Valid boot was demonstrated with the compiled production entry point (`node dist/main.js`) using default valid configuration. `GET /api/v1/projects` with a valid `X-Org-Id` returned HTTP 200, and Nest logged that the application started successfully. The process was stopped after the check.
- **AC2.1:** Boot drills are now demonstrated: invalid `PORT`, multiple invalid values, and the cross-field page-size rule were exercised previously; this review confirmed valid startup and a successful API request.
- **AC2.2:** The edge-case requests are present in `docs/http/phase2.http`; the oversized-body request is an executable PowerShell drill in `docs/http/phase2-config-drills.md`. Coverage now includes boundary DTO validation/transformations, query and sort rejection cases, malformed/prototype-sensitive JSON, and the 256 KiB body limit (`test/acceptance-regression.e2e-spec.ts`, `src/app.validation.spec.ts`, `test/remediation.e2e-spec.ts`, and `test/pagination.e2e-spec.ts`). Prior manual Lab 4 checks exercised valid and invalid query/filter/sort behavior. Tests cover the acceptance cases, but not every HTTP example was individually replayed against the standalone server during this gate review.
- **AC2.7:** Regression evidence includes E2E tests for tenant isolation and same project keys in different organizations, project/task lifecycle, valid/invalid task transitions, archived-project restrictions, task numbering and deletion/cascade, Location/PATCH behavior, filters/sorts, and pagination (`test/acceptance-regression.e2e-spec.ts`, `test/remediation.e2e-spec.ts`, `test/projects.e2e-spec.ts`, `test/pagination.e2e-spec.ts`). Full scenario coverage was not mapped against every Phase 1 HTTP request, so retain AC2.7 as partial rather than claiming complete criterion-by-criterion demonstration.
- **2026-12-01 acceptance regression checkpoint:** Added `test/acceptance-regression.e2e-spec.ts` with six cohesive E2E tests covering Phase 2 request boundaries and Phase 1 regressions. An initial test assumed duplicate project keys within one organization must conflict; no such rule is stated in the curriculum or current contract, so that unsupported assertion was removed. Same keys across organizations are now confirmed to remain independent. The test does not change production behavior.
- **Verification after acceptance tests:** `npm test` passed (181 tests, 18 files); `npm run test:e2e` passed (19 tests, 5 files); `npm run type-check`, `npm run lint`, `npm run build`, `npm run format:check`, focused Prettier checks, and `git diff --check` passed. Focused Prettier initially flagged the new test; formatting was applied and the final checks passed.
- **Hosted CI and viva:** The learner reports GitHub CI was green after pushing commit `43c1d83`; this could not be independently checked because GitHub CLI is unavailable in the environment. The learner reports their mentor waived the Phase 2 viva. Record this as a reported waiver, not a passed viva; the curriculum's formal sign-off rule says the viva must be passed and defines no waiver process.
- **Sign-off remains open:** AC2.7's complete scenario mapping is still outstanding. The learner reports a mentor viva waiver; record it as a waiver, not as a passed viva, because the curriculum's formal sign-off requires a passed viva and defines no waiver process. Phase 1's formal sign-off is also “Not recorded” despite being Phase 2's stated prerequisite. Therefore Phase 2 is not signed off.
- **2026-12-02 Phase 3 Lab 2 audit fixes:** Added database UUID defaults, disabled implicit extension installation, introduced deterministic `priority_rank` ordering and nulls-first due-date indexing, added the destructive-test database guard, expanded definition-level constraint/index and delete-semantics tests, strengthened seed verification, and added unit/E2E tests to CI. Verified against a temporary PostgreSQL 18 cluster; Lab 3 persistence work remains outstanding.
- **2026-12-03 Phase 3 Lab 3 persistence repositories:** Made task persistence asynchronous, added PostgreSQL project and task repositories bound through the existing abstractions, preserved organization scoping and API mapping, kept in-memory implementations for fast tests, and added opt-in project/task repository and HTTP regression suites against PostgreSQL. Verified with real-database, unit/E2E, and static checks. Transactions, keyset pagination, bulk creation, N+1/EXPLAIN evidence, and acceptance-criterion demonstration remain outstanding.
- **2026-12-04 Phase 3 checkpoint 1 transactions:** Added a narrow `UnitOfWork` transaction boundary, transaction-bound PostgreSQL repositories, pessimistic project-row locking, atomic task-number allocation, and atomic project deletion. Removed the compensating delete and the `updateTaskNumber` bridge. Added concurrent-create, rollback, and cross-tenant coverage against PostgreSQL, plus updated unit tests. Verified with real-database unit/E2E suites and static checks. Keyset pagination, bulk creation, N+1/EXPLAIN evidence, and acceptance-criterion demonstration remain outstanding.

## Checkpoint — Phase 2 Lab 4 Part 3

### Implemented

- Added `ParseSortPipe`, which applies endpoint-specific allow-lists, parses comma-separated terms into `{ field, direction }` instructions, uses the configured default when `sort` is omitted, and rejects unsupported fields, duplicate fields, empty terms, non-string values, and more than three terms with HTTP 400.
- Applied the pipe to both list endpoints. The DTO continues validating the raw `sort` query value as a string; the boundary pipe produces the structured sort instructions passed through the service to the repository.
- Updated both in-memory repositories to compare only explicit supported fields. Sort clauses are applied in order; later clauses break ties. Task priorities use the domain order LOW, MEDIUM, HIGH, URGENT.
- Added unit tests for sort parsing/invalid syntax and repository multi-field ordering. No HTTP documentation was changed; that belongs to Part 4.

### Verification

- Manual HTTP checks passed for project `sort=name,key`, task `sort=-priority,createdAt`, and 400 responses for unknown fields, duplicates, empty fields, and more than three fields.
- `npm test`: passed (171 tests across 17 files).
- `npm run test:e2e`: passed (12 tests across 4 files).
- `npm run type-check`, `npm run lint`, `npm run build`, focused Prettier check, and `git diff --check`: passed.
- HTTP example updates and Part 4 verification remain outstanding; Lab 4 and Phase 2 are not marked complete.

## Checkpoint — Phase 2 Lab 4 Part 4

### Implemented and demonstrated

- Added `docs/http/phase2.http` with project and task setup requests, pagination and sort examples, multi-status/multi-priority filtering, assignee/unassigned filters, and invalid/conflicting query examples.
- Manually exercised the project and task endpoints. Valid checks covered pagination, project `sort=name,key`, descending project sort, task multi-status/multi-priority filtering, task `sort=-priority,createdAt`, assignee filtering, and assigned/unassigned filtering.
- Confirmed HTTP 400 responses for invalid page/limit values, unsupported/duplicate/empty/excess sort terms, invalid task boolean/UUID/enums, and conflicting `unassigned=true` plus `assigneeId`.
- No new automated acceptance-specific E2E tests were added; verification follows the requested manual-exercise approach. Existing automated tests were run as regression checks.
### Verification

- `npm test`: passed (171 tests across 17 files).
- `npm run test:e2e`: passed (12 tests across 4 files), retaining the existing Phase 1 E2E scenarios.
- `npm run type-check`, `npm run lint`, `npm run build`, and `git diff --check`: passed.
- Lab 4 Parts 1–4 are implemented and verified. Phase 2-wide acceptance evidence, CI sign-off, viva, and learner sign-off remain outstanding.

## Checkpoint — Phase 2 Lab 5 Part 1

### Implemented

- Updated `ParseSortPipe` so an unsupported field's `BadRequestException` lists the configured allowed fields.
- Added tests confirming the error uses each endpoint's configured list, while existing tests continue covering defaults, ascending/descending terms, multiple fields, duplicates, empty segments, and the three-field limit.
- The pipe remains generic: it only uses the allow-list provided through its constructor and has no project/task/controller/service-specific behavior.

### Verification

- `npm test -- src/common/pipes/parse-sort.pipe.spec.ts`: passed (8 tests).
- `npm run type-check`, `npm run lint`, and focused Prettier check: passed.
- Lab 5 Part 1 is implemented and tested. Parts 2–4 remained at that checkpoint; Phase 2 is not signed off.

## Checkpoint — Phase 2 Lab 5 Part 2

### Implemented

- Added `ParseCsvEnumPipe` in `src/common/pipes/parse-csv-enum.pipe.ts`. It receives an enum-like string-value object through its constructor, leaves an omitted optional value as `undefined`, rejects non-string inputs, validates every comma-separated value, and returns unique values in first-seen order.
- Added focused tests for omitted/single/multiple values, duplicate removal, invalid and lowercase values, empty segments, and repeated query parameters represented as an array.
- Kept this checkpoint limited to the reusable pipe and its tests. DTO/controller integration is Lab 5 Part 3.

### Verification

- `npm test -- src/common/pipes/parse-csv-enum.pipe.spec.ts src/common/pipes/parse-sort.pipe.spec.ts`: passed (16 tests across 2 files).
- `npm run type-check` and `npm run lint`: passed.
- Focused Prettier check and `git diff --check`: passed. The initial Prettier check identified formatting in the new pipe/spec; they were formatted and the check passed on rerun.
- Lab 5 Parts 1–2 were implemented and tested at this checkpoint; Phase 2 is not signed off.

## Checkpoint — Phase 2 Lab 5 Parts 3–4

### Implemented and demonstrated

- Added runtime status/priority value objects in `projects.types.ts` and `tasks.types.ts`. The existing TypeScript status/priority types are now derived from those values, so the same allowed-value source supports compile-time types and runtime pipe validation.
- Connected `ParseCsvEnumPipe` to project status and task status/priority query parameters. Project status filters now support arrays, and the in-memory project repository matches any requested status. Task filters were already array-shaped and now receive validated arrays directly from the pipe.
- Retained `ParseSortPipe` at both project/task list endpoints with their existing endpoint-specific allow-lists and defaults.
- Removed CSV splitting and enum validation from `TaskFiltersDto`. The query DTOs use `@Allow()` for pipe-owned raw query keys so the global `ValidationPipe` whitelist accepts the fields; the custom pipes, rather than the DTOs, perform their actual validation and transformation.
- Controllers replace the raw DTO query values with the pipe outputs before calling services. Services pass those validated filters to repositories; repositories filter the structured values.
- Added E2E cases for multiple project statuses, combined task status/priority CSV filters, repeated status/priority query parameters returning 400, and unsupported project/task sort fields returning 400.
- Updated `docs/http/phase2.http` to show CSV status filtering and repeated status parameters rejected with HTTP 400.
- Verified the final call sites: `ParseSortPipe` is used by both list endpoints; `ParseCsvEnumPipe` is used for project status and task status/priority across the project and task list endpoints. CSV splitting now exists in the shared pipe rather than feature DTOs/controllers.

### Verification

- Focused integration/unit tests: passed (83 tests across 8 files).
- `npm test`: passed (180 tests across 18 files).
- `npm run test:e2e`: passed (13 tests across 4 files).
- `npm run type-check`, `npm run lint`, `npm run build`, focused Prettier check, and `git diff --check`: passed.
- `npm run format:check`: failed because 10 existing unrelated files are not formatted (`src/app.controller.spec.ts`, `src/app.controller.ts`, `src/app.service.ts`, `src/app.validation.spec.ts`, `src/common/decorators/org-id.decorator.ts`, `src/common/pagination.ts`, `src/config/env.validation.ts`, `src/projects/repositories/projects.repository.stub.ts`, `src/projects/repositories/projects.repository.ts`, and `src/tasks/Repositories/tasks.repository.ts`). It also reports existing formatting differences in `test/remediation.e2e-spec.ts`; those unrelated legacy lines were left unchanged rather than reformatting the whole test file.
- Lab 5 Parts 1–4 are implemented and tested. Phase 2-wide acceptance review, CI sign-off, viva, and learner sign-off remain outstanding.

## Checkpoint — Phase 3 Lab 1: database foundation

### Implemented

- Added `compose.yaml` with PostgreSQL 17, a named data volume, and a `pg_isready` healthcheck. The container listens on `5432`; the host default is `5433` to avoid clashing with an existing local PostgreSQL process discovered during verification.
- Added a required `DATABASE_URL` to environment validation. It must be a well-formed `postgres:` or `postgresql:` URL with a host and database name. Validation errors redact the value because connection strings can contain credentials.
- Added `DatabaseModule`, which registers `TypeOrmModule.forRootAsync` with the validated `DATABASE_URL`, `synchronize: false`, `autoLoadEntities: true`, and bounded connection retries. No entities or migrations exist yet.
- Registered `DatabaseModule` in `AppModule` and enabled Nest shutdown hooks in `main.ts` so signal-driven shutdown can close the TypeORM `DataSource`.
- Added `test/setup-env.ts` so module-level tests can satisfy configuration validation without a live database, and a shared test `DataSource` stub so existing unit/E2E suites remain database-independent. No application behavior changed.
- Added `test/database.integration.spec.ts`, skipped by default and run explicitly with `DATABASE_TEST_URL`, to prove a real connection can open, execute `SELECT 1`, and close.
- Documented local PostgreSQL usage in `README.md` and `.env.example`.

### Verification

- `docker compose up -d`: PostgreSQL container started and reported healthy on host port `5433`.
- `DATABASE_TEST_URL=postgresql://taskflow:taskflow@localhost:5433/taskflow npm test -- test/database.integration.spec.ts`: passed (1 test). The test confirmed `DataSource.isInitialized === true`, a successful `SELECT 1`, and `DataSource.isInitialized === false` after `module.close()`.
- Compiled boot drill: `node dist/main.js` with the same `DATABASE_URL` started successfully, and `GET /api/v1/projects` returned HTTP 200. `pg_stat_activity` showed the app's PostgreSQL connection while it ran; after the process stopped, no app connection remained.
- `npm test`: passed (19 files, 185 tests; 1 integration file skipped without `DATABASE_TEST_URL`).
- `npm run test:e2e`: passed (5 files, 19 tests).
- `npm run type-check`, `npm run lint`, `npm run build`, `npm run format:check`, focused Prettier checks for `compose.yaml` and `README.md`, and `git diff --check`: passed.

### Not done in this checkpoint

- No organization, user, project, or task entities, tables, constraints, indexes, migrations, or seed data exist yet.
- Project and task repositories remain in memory; persistence, transactions, pagination behavior, and API responses are unchanged.
- Phase 3 acceptance criteria (AC3.1–AC3.9) are not demonstrated.
- The curriculum requires mentor approval for TypeORM. The learner selected TypeORM and instructed implementation, but that approval is not documented in this repository and remains an open compliance item.

### Next action

The learner reviews Lab 1 and explicitly authorizes Lab 2: relational model, forward-only migrations, constraints, indexes, and seed data.

## Checkpoint — Phase 3 Lab 2: relational schema, migrations, constraints, indexes, and seed data

### Implemented

- Added `OrganizationEntity`, `UserEntity`, `ProjectEntity`, and `TaskEntity` under `src/database/entities/`. They mirror the committed schema and register tenant-scoped columns, uniqueness, and index metadata with TypeORM.
- Added `src/database/migrations/1764585600000-InitialSchema.ts`, a single forward-only SQL migration that creates `organizations`, `users`, `projects`, and `tasks` with primary keys, foreign keys, uniqueness, check constraints, and eight B-tree/composite indexes. Its `down()` deliberately throws.
- Added a composite `tasks → projects` foreign key on `(organization_id, project_id)` and a composite `tasks → users` assignee foreign key on `(organization_id, assignee_id)` with `ON DELETE SET NULL (assignee_id)`. This makes cross-tenant references invalid at the database level.
- Kept project keys non-unique within an organization, preserving the Phase 2 behavior. Task numbers are unique per `(organization_id, project_id)`.
- Added `src/database/data-source.ts` for the TypeORM CLI and `src/database/seed.ts` with fixed UUIDs and timestamps for two organizations, three users, three projects, and four tasks. Seed inserts use `ON CONFLICT (id) DO UPDATE`, so repeated runs restore the same rows.
- Added `db:migrate`, `db:migration:show`, and `db:seed` scripts. They build first, then load `.env` through Node's `--env-file-if-exists` support. No `down` command was added because migrations are forward-only.- Registered the four entities in `DatabaseModule`; `synchronize` remains `false`.
- Documented migration, seed, and opt-in schema-test commands in `README.md`, and documented `DATABASE_TEST_URL` in `.env.example`.
- Added `test/schema.integration.spec.ts` for real DDL, constraints, indexes, cross-tenant rejection, and repeatable seed data, plus a unit test proving the migration refuses to reverse.

### Verification

- Created a separate `taskflow_test` database with `docker compose exec -T postgres createdb -U taskflow taskflow_test`.
- First `npm run db:migrate` attempt failed: `TypeORMError: InitialSchema migration name is wrong. Migration class name should have a JavaScript timestamp appended.` The class was renamed to `InitialSchema1764585600000` and all imports were updated.
- After the fix, `DATABASE_URL=.../taskflow_test npm run db:migrate` passed. It created four tables, the TypeORM `migrations` table, and all eight named indexes, then recorded `InitialSchema1764585600000`.
- `DATABASE_URL=.../taskflow_test npm run db:migration:show` reported `[X] 1 InitialSchema1764585600000`.
- `DATABASE_URL=.../taskflow_test npm run db:seed` passed and printed `Seed data applied.` The integration test then ran the seed function twice and confirmed identical row counts.
- `DATABASE_TEST_URL=.../taskflow_test npm test -- test/schema.integration.spec.ts src/database/migrations/1764585600000-InitialSchema.spec.ts`: passed (2 files, 8 tests).
- `npm test`: passed (20 files, 186 tests; 2 files and 8 tests skipped because the integration suite is opt-in).
- `npm run test:e2e`: passed (5 files, 19 tests).
- `npm run type-check`, `npm run lint`, `npm run build`, `npm run format:check`, and `git diff --check`: passed. `git diff --check` emitted a CRLF normalization warning for `package.json` but returned success.

### Not done in this checkpoint

- Project and task repositories still use in-memory implementations. API behavior, services, and response shapes are unchanged.
- No persistence repositories, transaction boundaries, offset/keyset pagination, bulk creation, N+1 work, EXPLAIN evidence, or PostgreSQL-backed regression suite were added.
- Phase 3 acceptance criteria AC3.1–AC3.9 are not demonstrated yet.
- Requirements were taken from the Phase 3 section of `docs/TASKFLOW-CURRICULUM.md`. Targeted PDF text extraction was unavailable in this environment without adding a parsing dependency, so exact PDF-only wording was not independently verified.
- The curriculum requires mentor approval for TypeORM. The learner selected TypeORM and instructed implementation, but that approval is still not documented in this repository.

### Next action

The learner reviews Lab 2 and explicitly authorizes Lab 3: persistence repositories bound through the existing abstractions, without moving ahead to later Phase 3 work.

## Checkpoint — Phase 3 Lab 2 audit fixes

### Scope

This checkpoint fixed the actionable findings from the independent Lab 2 audit. It did not start Lab 3 persistence repositories, services, transactions, pagination, bulk creation, N+1 work, or EXPLAIN evidence.

### Implemented

- Added `DEFAULT gen_random_uuid()` to all four primary-key columns in the initial migration. PostgreSQL 13+ provides `gen_random_uuid()` in core, so no database extension is required. TypeORM entity inserts that omit an ID now rely on the database default instead of failing.
- Set `installExtensions: false` on both the application DataSource and the CLI DataSource. `uuidExtension: 'pgcrypto'` only tells TypeORM which built-in function name to use; it does not install an extension. Connecting or booting the application can no longer create `uuid-ossp` or another extension implicitly.
- Added a stored generated `priority_rank` column to `tasks`: `LOW = 1`, `MEDIUM = 2`, `HIGH = 3`, `URGENT = 4`, and unset priority `= 0`. The priority index now uses `priority_rank`, so ascending priority matches the domain order and puts unset priorities first.
- Changed the due-date index to `(organization_id, project_id, due_date ASC NULLS FIRST)`. A forward scan supports ascending nulls-first ordering; a backward scan supports descending nulls-last ordering, matching the in-memory repository.
- Added `project_id` to the assignee and due-date indexes so they match the tenant-plus-project access pattern. The assignee index remains partial on `assignee_id IS NOT NULL`.
- Extended entity metadata to reduce drift from the migration: named check constraints, column defaults, relationships with matching foreign-key names, and the generated priority column. The migration remains the schema source of truth; TypeORM cannot express every index direction/null-order detail or PostgreSQL's column-list `ON DELETE SET NULL (assignee_id)` variant in decorators.
- Added a test-database safety guard. Schema tests now refuse to run unless `DATABASE_TEST_URL` has a standalone `test` segment in the database name and does not point at the same database as `DATABASE_URL`. The test placeholder `DATABASE_URL` was changed from `taskflow_test` to `taskflow` so it cannot be confused with the real test database.
- Replaced name-only schema assertions with definition-level checks for constraint types, columns, check expressions, foreign-key actions, unique keys, index column order, direction, null ordering, and partial predicates.
- Added integration coverage for database-generated UUIDs through both raw SQL and TypeORM entity saves, generated priority ranks, priority and due-date ordering, duplicate project keys within/across organizations, and delete semantics: organization cascade, project cascade, and assignee `SET NULL` without deleting the task.
- Strengthened seed verification: repeated seeding must restore a changed project name and task priority, not merely preserve row counts.
- Added `npm test` and `npm run test:e2e` to CI so unit and E2E regressions run on every push and pull request.
- Documented UUID generation, disabled implicit extensions, ordering requirements for Lab 3, and the test-database guard in `README.md`.

### Verification

Docker was unavailable, so verification used an isolated temporary PostgreSQL 18 cluster initialized with the installed PostgreSQL binaries on port `5434`. The existing local PostgreSQL service on port `5432` was not modified, and the temporary cluster was stopped and deleted after verification.

- Fresh `npm run db:migrate` against an empty temporary database: passed and created the four tables, constraints, generated priority column, eight indexes, and the migration record.
- `npm run db:migration:show`: reported `[X] 1 InitialSchema1764585600000`.
- `npm run db:seed` run twice: passed both times, and the integration test confirmed changed seed rows were restored.
- Extension check after migration and application connection: only `plpgsql` was installed; neither `uuid-ossp` nor `pgcrypto` was created.
- `DATABASE_TEST_URL=... npm test`: passed 215 tests across 23 files, including both opt-in database integration suites.
- `npm test` without `DATABASE_TEST_URL`: passed 198 tests across 21 files, with 2 integration files and 17 tests skipped.
- `npm run test:e2e`: passed 19 tests across 5 files.
- `npm run type-check`, `npm run lint`, `npm run build`, `npm run format:check`, and `git diff --check`: passed. Formatting was applied to the new and changed files before the final check. `git diff --check` emitted only CRLF normalization warnings for `.github/workflows/ci.yml` and `package.json`.
- The safety guard has focused unit coverage for missing/malformed/non-PostgreSQL URLs, names without a test segment, and equality with the application database.

### Not done in this checkpoint

- Project and task repositories still use synchronous in-memory implementations. The audit's repository-contract handoff risk remains intentionally deferred to Lab 3, where persistence requires asynchronous repository methods, generated-ID reloading, and organisation-scoped queries.
- No PostgreSQL-backed API behavior, transaction boundaries, offset/keyset pagination, bulk creation, N+1 evidence, or EXPLAIN evidence was added.
- Phase 3 acceptance criteria AC3.1–AC3.9 are still not demonstrated.
- The initial migration was edited rather than followed by a second migration because it had not yet been committed. Any existing local test schema must be recreated to observe the changes.
- Requirements were taken from the Phase 3 section of `docs/TASKFLOW-CURRICULUM.md`; exact PDF-only AC3.1–AC3.9 wording has not been independently extracted.
- The curriculum requires mentor approval for TypeORM. That approval remains undocumented in this repository.

### Next action

The learner reviews the audit fixes and the updated entity/schema relationship, then explicitly authorizes Lab 3: persistence repositories bound through the existing abstractions.

## Checkpoint — Phase 3 Lab 3: PostgreSQL persistence repositories

### Scope

This checkpoint replaces in-memory persistence with PostgreSQL repositories behind the existing abstractions. It preserves controller/service behavior, explicit response mapping, and organization scoping. It does not add transaction boundaries, keyset pagination, bulk creation, N+1 evidence, EXPLAIN evidence, or any Phase 4+ work.

### Implemented

- Made `TasksRepository` asynchronous: `create`, `findById`, `findByProject`, `update`, `delete`, and `deleteByProject` now return promises. `InMemoryTasksRepository` implements the same asynchronous contract, and its internal lookups are awaited.
- Updated `TasksService` and `ProjectsService.deleteProject` to await task persistence. No request/response behavior was intentionally changed.
- Added `PostgresProjectsRepository` (`src/projects/repositories/projects.repository.postgres.ts`). It uses the injected TypeORM `DataSource`, maps `ProjectEntity` rows to the `Project` domain type (including `Date` to ISO strings), scopes every operation by organization, applies status filters and allow-listed sorting, paginates with `skip`/`take`, reloads generated database values after inserts and updates, and preserves the no-op update behavior that leaves `updatedAt` unchanged.
- Added `PostgresTasksRepository` (`src/tasks/Repositories/tasks.repository.postgres.ts`). It applies the same tenant scoping and reload strategy, supports status/priority/assignee/unassigned filters, orders by the stored `priority_rank` column and explicit due-date null ordering, and preserves the task-number uniqueness enforced by `(organization_id, project_id, number)`.
- Bound `ProjectsRepository` to `PostgresProjectsRepository` and `TasksRepository` to `PostgresTasksRepository` in their Nest modules.
- Added `test/test-app.ts`, which builds the fast test module with the in-memory repository providers and the stubbed `DataSource`. Updated the existing unit/E2E suites to use it, so they remain independent of a running PostgreSQL instance.
- Added opt-in real-database coverage:
  - `test/projects.repository.integration.spec.ts` — project persistence, defaults, duplicate keys, tenant scoping, status filtering, sorting, pagination, partial updates, explicit nulls, no-op timestamps, and deletes.
  - `test/tasks.repository.integration.spec.ts` — task persistence, generated values, cross-tenant FK rejection, tenant scoping, filters, priority/due-date ordering, pagination, partial updates, and deletes.
  - `test/postgres-api.e2e-spec.ts` — boots the real modules and repositories against PostgreSQL and exercises project/task HTTP lifecycles, numbering, filtering, pagination, organization isolation, project deletion cascades, and archived-project conflicts.
- Added `test/support/repository-test-database.ts` for guarded test DataSource creation, migrations, truncation, and tenant fixtures. Updated `README.md` to describe the PostgreSQL repository bindings and the opt-in suites.
- Preserved the in-memory repository implementations for unit and fast E2E tests; production module bindings now use PostgreSQL.

### Verification

Verified on 2026-12-03 against an isolated temporary PostgreSQL 18.3 cluster on port `5434` because Docker was unavailable. The local PostgreSQL service on port `5432` was not modified. Destructive suites were run with `--no-file-parallelism` because they share and truncate one test database.
- `npx vitest run --no-file-parallelism test/projects.repository.integration.spec.ts test/tasks.repository.integration.spec.ts`: passed 21 tests across 2 files.
- `npx vitest run --config ./vitest.config.e2e.ts --no-file-parallelism test/postgres-api.e2e-spec.ts`: passed 6 tests.
- `DATABASE_TEST_URL=... npm test -- --no-file-parallelism`: passed 236 tests across 25 files, including the schema, connection, project repository, and task repository integration suites.
- `DATABASE_TEST_URL=... npm run test:e2e -- --no-file-parallelism`: passed 25 tests across 6 files.
- `npm test` without `DATABASE_TEST_URL`: passed 198 tests; 38 tests in 4 integration files were skipped as expected.
- `npm run test:e2e` without `DATABASE_TEST_URL`: passed 19 tests; the 6 real-database API tests were skipped as expected.
- `npm run type-check`, `npm run lint`, `npm run build`, `npm run format:check`, and `git diff --check`: passed after formatting the changed files.

### Not done in this checkpoint

- Project deletion and task-number allocation still perform separate repository calls rather than an atomic transaction. Transaction boundaries and concurrency/rollback drills remain for later Phase 3 work.
- No keyset pagination, bulk creation, N+1 measurement, or EXPLAIN evidence was added. Existing offset pagination was preserved, not redesigned.
- Phase 3 acceptance criteria AC3.1–AC3.9 are still not demonstrated. Requirements were taken from the Phase 3 section of `docs/TASKFLOW-CURRICULUM.md`; exact PDF-only acceptance-criterion wording has not been independently extracted.
- The curriculum requires mentor approval for TypeORM. That approval remains undocumented in this repository.
- CI has no PostgreSQL service, so the real-database suites remain opt-in and are skipped there.

### Next action

The learner reviews the Lab 3 repositories, module bindings, and database-backed test strategy, then decides the next Phase 3 working unit. Do not treat Lab 3 as Phase 3 sign-off.

## Checkpoint — Phase 3 checkpoint 1: transactional task creation and project deletion

### Scope

This is a tutoring checkpoint, not an official curriculum Lab 4 subdivision. It addresses only the two non-atomic flows identified after Lab 3: task creation (task insert plus project counter increment) and project deletion (task cleanup plus project delete). It does not add keyset pagination, bulk creation, N+1 measurement, EXPLAIN evidence, or any Phase 4+ work. No intentional API request/response change was made.

### Implemented

- Added `src/database/unit-of-work.ts` with:
  - `TransactionRepositories`, the set of repositories bound to one transaction.
  - `UnitOfWork.run(work)`, an abstract boundary whose callback must complete for the transaction to commit.
- Added `src/database/postgres-unit-of-work.ts`. It uses `DataSource.transaction`, constructs transaction-bound `PostgresProjectsRepository` and `PostgresTasksRepository` instances from the transaction's `EntityManager`, and passes them to the callback. A thrown error rolls back every operation performed through those instances.
- Added `src/database/unit-of-work.module.ts` so feature modules can inject `UnitOfWork` without either feature module owning the other's repository providers.
- Added `ProjectsRepository.findByIdForUpdate(orgId, id)`. The PostgreSQL implementation uses `findOne` with `lock: { mode: 'pessimistic_write' }`, which emits `SELECT ... FOR UPDATE`. The in-memory implementation and repository stub implement the same contract; the in-memory version does not emulate row locks.
- Changed the PostgreSQL project/task repository constructors to accept `DataSource | EntityManager`, so one class works both as an injected application provider and as a transaction-bound instance created by the unit of work.
- Reworked `TasksService.createTask` to run inside `UnitOfWork.run`:
  1. Lock the project row with `findByIdForUpdate`.
  2. Return 404 if the project is missing, or 409 if it is archived.
  3. Read `nextTaskNumber`, insert the task, and update the project counter with `projects.update`.
  4. Return the mapped response only after the callback succeeds.
     The manual compensating `tasksRepository.delete` and the `ProjectsService.updateTaskNumber` bridge were removed; the database transaction now provides the rollback.
- Reworked `ProjectsService.deleteProject` to run inside `UnitOfWork.run`: lock the project row, delete that project's tasks, delete the project, and throw 404 if the project disappeared before deletion. The project lock serializes deletion against task creation, which takes the same lock.
- Updated `ProjectsModule` and `TasksModule` to import `UnitOfWorkModule`. `ProjectsModule` no longer depends on `TasksRepositoryModule`, because deletion now receives a transaction-bound task repository through the unit of work.
- Preserved explicit task deletion before project deletion instead of relying on the existing `ON DELETE CASCADE`; this keeps the previous deletion behavior and makes the dependency explicit. The cascade remains a database-level safety net.
- Added `test/support/in-memory-unit-of-work.ts` for fast tests. It passes the existing in-memory repository instances to the callback; it does not simulate rollback.
- Updated `test/test-app.ts` to create one in-memory project repository, one in-memory task repository, and one unit of work around those same instances, then override all three provider tokens. This is necessary because the feature modules and `UnitOfWorkModule` are separate Nest module scopes.
- Updated the task/project service specs for the new transaction seam and added/updated cases for missing projects, archived projects, counter failures, successful project deletion, missing projects on delete, and a project disappearing before deletion.
- Added `test/unit-of-work.integration.spec.ts` (opt-in PostgreSQL) covering:
  - Five concurrent task creations allocate `1..5` without duplicate numbers, and the counter ends at `6`.
  - A failure after task insert and counter update rolls back both changes.
  - A failure after task cleanup during project deletion restores the deleted tasks.
  - Locking/reading a foreign organization's project returns `null`, preserving tenant scoping.
- Extended `test/postgres-api.e2e-spec.ts` with five concurrent HTTP task creations, asserting distinct numbers `1..5` and a final counter of `6`.

### Verification

Verified on 2026-12-04 against an isolated temporary PostgreSQL 18.3 cluster on port `5434` because Docker was unavailable. The local PostgreSQL service on port `5432` was not modified. The destructive suites were run with `--no-file-parallelism`, and the temporary cluster was stopped and deleted after verification.

- Focused service specs (`src/tasks/tasks.service.spec.ts` and `src/projects/projects.service.spec.ts`): passed 57 tests across 2 files.
- `DATABASE_TEST_URL=... npm test -- --no-file-parallelism`: passed 240 tests across 26 files, including the new unit-of-work integration suite and all existing real-database integration suites.
- `DATABASE_TEST_URL=... npm run test:e2e -- --no-file-parallelism`: passed 26 tests across 6 files, including the concurrent HTTP task-creation test.
- `npm test` without `DATABASE_TEST_URL`: passed 198 tests; 42 tests across 5 files were skipped as expected (opt-in integration suites).
- `npm run test:e2e` without `DATABASE_TEST_URL`: passed 19 tests; the 7 real-database API tests were skipped as expected.
- `npm run type-check`, `npm run lint`, `npm run build`, `npm run format:check`, and `git diff --check`: passed. Prettier flagged two changed files during the first final check; they were formatted, and the full suites and checks were rerun on the formatted code.

### Not done in this checkpoint

- Keyset/cursor pagination, bulk task creation, N+1 measurement, and EXPLAIN evidence remain outstanding.
- Phase 3 acceptance criteria AC3.1–AC3.9 are still not demonstrated, and this checkpoint is not Phase 3 sign-off.
- CI still has no PostgreSQL service, so the real-database suites remain opt-in and are skipped there.
- The curriculum requires mentor approval for TypeORM. That approval remains undocumented in this repository.
- The in-memory unit of work used by fast tests does not emulate rollback or row locking; rollback and concurrency evidence comes from the PostgreSQL integration suites.
- Requirements were taken from the Phase 3 section of `docs/TASKFLOW-CURRICULUM.md`; exact PDF-only AC3.1–AC3.9 wording has not been independently extracted.

### Next action

The learner reviews the transaction boundary, repository locking, rollback behavior, and the new tests. Do not start the next working unit (keyset/cursor pagination) until the learner explicitly authorizes it.

## Checkpoint — Phase 3 keyset/cursor pagination (AC3.7 implementation)

### Scope

Implement the organization-wide `GET /api/v1/tasks` feed using keyset pagination. The agreed query supports `limit`, `cursor`, and optional `projectId`, `status` (CSV), and `assigneeId` filters. Ordering is `createdAt DESC, id DESC`. The cursor is Base64URL-encoded JSON containing both `createdAt` and `id`. Every query remains scoped to the supplied organization. The response has `data` and `meta: { limit, hasMore, nextCursor }`, without a total count.

### Implemented

- Added a query DTO for limit, cursor, project, status and assignee inputs. The configured `MAX_PAGE_SIZE` is the single endpoint limit ceiling.
- Added strict cursor decoding/encoding. Cursor timestamps preserve PostgreSQL's six-digit microsecond precision; malformed payloads, unsupported timestamp precision and non-UUID task IDs return HTTP 400.
- The PostgreSQL repository selects the cursor timestamp as formatted UTC text instead of relying on JavaScript `Date`, preventing precision loss at page boundaries. The in-memory repository returns the same repository-record shape and resolves project metadata through its in-memory project repository; assignee names remain `null` when the test double has no user metadata.
- Removed the DTO's hard-coded `@Max(500)`. `PaginationOptionsPipe` now provides the endpoint's single maximum through `MAX_PAGE_SIZE`, which environment validation caps at 500.
- Added a repository feed contract and PostgreSQL implementation. It joins project and assignee data in the page query, applies tenant and optional filters, uses the composite cursor predicate, orders by both cursor columns descending, and fetches one extra row to determine `hasMore`.
- Added the `GET /tasks` controller route and service orchestration. The service decodes the cursor, trims the extra row, and generates the next cursor from the final returned item.
- Updated the in-memory repository contract implementation for the new method. Its feed uses in-memory filtering and ordering; because that test double does not own project/user data, its related project/assignee values are placeholders and it is not evidence for the production join behavior.

### Verification and outstanding evidence

- Added cursor unit tests for millisecond and microsecond timestamp round-trips and malformed values. Extended the PostgreSQL API suite with a microsecond-boundary pagination test, project/status/assignee filter coverage, and a page-size ceiling assertion.
- No tests, linting, type-checking, formatting checks, build, or database verification were run during this remote update. The new PostgreSQL tests still require the opt-in test database. Do not treat this checkpoint as verified until local checks are run.
- AC3.7 is implemented but not demonstrated. The 45-task 20/20/5 cursor walk and garbage-cursor HTTP 400 still need local execution.- Organization isolation is enforced in the repository query, but a live cross-organization HTTP test has not been run for this new endpoint.
- Bulk creation, N+1 statement-count evidence, EXPLAIN/index evidence, and the remaining Phase 3 acceptance criteria are outside this checkpoint.

### Next action

Pull this branch locally, inspect the implementation, then use OpenCode for local verification. Bring any failures or review findings back for correction on this same branch.


## Checkpoint - Phase 3 verification-fix follow-up (2026-12-08)

### Scope

Addressed the issues from the latest read-only verification report on `phase-3-completion`. No API contracts were changed. No destructive tests were run against the default development database.

### Implemented

- Preserved the intended DB constraint (project keys unique within an organization, reusable across organizations; `projects_organization_id_key_uq`). Updated schema integration coverage to assert same-org duplicate rejection and cross-org reuse, and updated the real-DB projects repository integration test to match the same contract.
- Preserved the Phase 3 scale seed (`src/database/seed.ts`, 5 orgs / 10 users per org / 4 projects per org / 5,000 tasks per project = 100,000 tasks, deterministic IDs, upsert/restore-on-rerun). Updated the schema integration seed test to verify the actual scale counts and deterministic upsert/restore behavior (changed project name and task priority/title, reran seed, confirmed restored values and unchanged counts). Added an explicit 120000ms test timeout for the large-seed restore test instead of weakening the seed.
- Fixed in-memory keyset feed cursor precision to match PostgreSQL microsecond behavior. `InMemoryTasksRepository.findFeed` now compares cursors using microsecond-aware timestamp ordering plus `id` tie-break (supports millisecond and 6-digit fractional-second timestamps), instead of millisecond-only `Date.parse` comparison.
- Added default service-level coverage for `GET /api/v1/tasks` feed orchestration in `src/tasks/tasks.service.spec.ts`: first page with `hasMore`/`nextCursor`, cursor decode + last-page `nextCursor: null`, and invalid-cursor rejection before repository access.
- Ran Prettier formatting fixes for the reported files.

### Verification (exact)

- `npm run build`: PASS.
- `npm run type-check`: PASS.
- `npm run lint`: PASS.
- `npm run format:check`: PASS ("All matched files use Prettier code style!").
- `npm test`: PASS. Test Files 22 passed | 5 skipped (27). Tests 204 passed | 42 skipped (246).
- `npm run test:e2e`: PASS. Test Files 5 passed | 1 skipped (6). Tests 19 passed | 11 skipped (30).
- Real PostgreSQL integration tests (dedicated alternative test DB, not default dev DB): `$env:DATABASE_TEST_URL='postgresql://taskflow:taskflow@localhost:5433/taskflow_review_test'; npx vitest run --no-file-parallelism` => PASS. Test Files 27 passed (27). Tests 246 passed (246).
- Real PostgreSQL e2e (same dedicated alternative test DB): `$env:DATABASE_TEST_URL='postgresql://taskflow:taskflow@localhost:5433/taskflow_review_test'; npx vitest run --config ./vitest.config.e2e.ts --no-file-parallelism` => PASS. Test Files 6 passed (6). Tests 30 passed (30).

### Not done / evidence gaps (Phase 3 not signed off)

- AC3.1-AC3.9 are not fully demonstrated/signed off.
- Bulk task creation requirement/evidence is still outstanding.
- N+1 query-count evidence and before/after fix evidence are still outstanding.
- EXPLAIN/index evidence for the required feed query is still outstanding.
- Full Phase 1/2 regression proof against PostgreSQL as a Phase 3 acceptance package is not fully recorded as demonstrated.
- Concurrency/rollback drills exist in tests but Phase 3 acceptance sign-off still requires the curriculum's full evidence/viva flow.
- TypeORM mentor approval required by the curriculum remains undocumented.
- No Phase 3 viva/sign-off.

## Checkpoint — Phase 3 bulk creation and performance evidence tooling

### Implemented on `phase-3-bulk-performance-evidence`

- Added `POST /api/v1/projects/:projectId/tasks/bulk` with a nested DTO. The request requires 1–50 task items and validates each item using the existing `CreateTaskDto`.
- Added `TasksRepository.bulkCreate` to the repository contract and implemented it in both in-memory and PostgreSQL repositories.
- PostgreSQL bulk creation uses one multi-row INSERT. The service locks the project once, inserts the batch, and advances `nextTaskNumber` once inside the existing UnitOfWork transaction.
- A missing or archived project is rejected before insertion. Database/transaction failures roll back both task rows and the counter update.
- Nested item validation errors on the bulk request return HTTP 422 with dotted paths; invalid batch sizes return HTTP 400.
- Added PostgreSQL E2E coverage for successful sequential numbering, the 40-item AC3.4 rollback drill with item 37 invalid, and the empty/over-50 request limits. Added service tests for the transaction orchestration.
- Added a forward-only migration for organization-wide and project/status task-feed indexes, registered it with the CLI and integration test DataSources, and added schema integration assertions.
- Added `npm run db:phase3-query-count`, which compares the naive per-row project/assignee lookup pattern with the production joined feed using TypeORM query logging.
- Added `docs/sql/phase3-index-evidence.sql` and `docs/phase3-performance-evidence.md` for repeatable before/after EXPLAIN measurements on the seeded 100k-task database.

### Verification status

- No build, type-check, lint, formatting, unit, E2E, or PostgreSQL integration commands have been run on this branch from this remote implementation session.
- The AC3.4 E2E test is written but has not yet been executed locally.
- AC3.5 query-count output has not yet been captured. The runbook/script are not themselves evidence.
- AC3.6 before/after EXPLAIN output has not yet been captured. The SQL script is not itself evidence.
- AC3.7 keyset cursor walk was already implemented on main, but its local verification must be checked against the current branch.
- Phase 3 is not signed off. AC3.1–AC3.9 demonstration, full PostgreSQL regression evidence, TypeORM mentor approval, viva, and learner sign-off remain subject to review.

### Next action

Pull this branch locally and run the checks and database drills in `docs/phase3-performance-evidence.md`. Fix any failures before opening or merging the PR.

## Update protocol

After each implementation checkpoint:

1. Record the checkpoint and its scope.
2. Record changed files or the feature delivered where useful.
3. Mark implementation status based on actual code changes.
4. Record exact test/check commands and results; failures stay visible.
5. Mark acceptance criteria demonstrated only when evidence exists.
6. Record unresolved issues and the next action.
7. Stop before the next checkpoint until the learner has reviewed and understood the current one.

Never fabricate dates, test results, completed labs, demonstrated acceptance criteria, viva results, or phase sign-offs. If the current state is unclear, ask the learner rather than guessing.


## Checkpoint — Phase 4 checkpoint 1: registration foundations

### Scope

Implemented the agreed first Phase 4 checkpoint: account schema foundations, Argon2id password hashing, and public organization registration. Login, token issuance, JWT guards, refresh-token persistence, and authorization remain outside this checkpoint.

### Implemented on `phase4/checkpoint-1-registration-foundations`

- Added `UserRole` with ADMIN, MANAGER, and MEMBER values.
- Extended the user entity with `passwordHash`, `role`, and `isActive`; password hashes are excluded from ordinary entity selects.
- Added a unique organization slug and a forward-only migration. Existing accounts receive a non-usable password sentinel and are marked inactive; existing users default to MEMBER.
- Added a global unique email constraint because the upcoming login contract identifies accounts by email. The migration fails with a clear message if legacy data contains duplicate email addresses across organizations.
- Added an Argon2id password-hashing provider using 19 MiB memory, 2 iterations, 1 lane, and a 32-byte digest. The PHC-encoded hash preserves its salt and parameters. A verify method is available for checkpoint 2.
- Added `POST /api/v1/auth/register`. It normalizes email, hashes the password, and creates the organization plus first ADMIN user inside one TypeORM transaction.- Registration explicitly assigns ADMIN and active=true; the request DTO has no role property, so the existing global whitelist/forbid policy rejects role over-posting.
- Added a safe response mapping, unit tests, HTTP examples, migration registration, and an Argon2 benchmark script.
- Added the migration to both the CLI DataSource and the PostgreSQL integration-test DataSource.
- Kept generated organization slugs deterministic in the Phase 3 seed and documented the new public registration route as public in Swagger.

### Deliberate contract boundary

The curriculum's final `POST /auth/register` response includes access and refresh tokens. Token issuance is checkpoint 2, so this checkpoint currently returns only the created organization and safe user profile. Checkpoint 2 must complete the token envelope and the register-then-`/me` flow.

### Verification status

- Code and focused tests have been committed to the feature branch.
- A local checkout of the repository and a configured PostgreSQL test database were not available in this remote editing session. Build, type-check, lint, unit tests, migration integration tests, and the Argon2 latency benchmark have not been run here.
- The package-lock entries for Argon2 were added to match package.json, but `npm ci` must confirm dependency installation in the repository environment.
- Do not mark AC4.1 or AC4.4 demonstrated yet. Token issuance, GET /auth/me, and a live HTTP over-posting check are still outstanding.
- Argon2 latency has not been measured. Run `npm run auth:benchmark` on the target machine and record the median in the PR.
- Phase 3 sign-off remains outstanding as previously recorded; proceeding with Phase 4 was an explicit learner decision, not a Phase 3 sign-off.

### Next action

Checkpoint 1 is merged. Checkpoint 2 has now been implemented on a separate branch; verify it using the Checkpoint 2 section below before proceeding to Checkpoint 3.


## Checkpoint — Phase 4 checkpoint 2: login and access-token issuance

### Scope

Added public login and short-lived access-token issuance. Refresh-token signing/storage/rotation, JWT verification in request guards, and authorization remain outside this checkpoint.

### Implemented on `phase4/checkpoint-2-login-access-tokens`

- Added `POST /api/v1/auth/login` and a validated login DTO.
- Login normalizes email and explicitly selects the `passwordHash` for Argon2id verification.
- Unknown emails and inactive legacy accounts use a dummy Argon2id hash; incorrect passwords verify against the stored account hash. Failure responses use the same `401 Invalid credentials` response.
- Added shared HS256 access-token issuance for both registration and login.
- Tokens contain `sub`, `org`, `role`, `iss`, `aud`, `iat`, `exp`, and `jti`.
- Registration now includes the access-token response fields while retaining explicit safe organization/user mapping.
- Added validated access-token environment settings and updated Swagger, HTTP examples, and focused tests.

### Verification status

- Implementation and test code are committed to the feature branch.
- No local build, type-check, lint, formatting, unit-test, PostgreSQL, or HTTP verification has been run from this remote implementation session.
- No GitHub Actions run was found for the branch's latest commit.
- Do not mark AC4.1 demonstrated: `GET /auth/me` and the complete register/login acceptance flow depend on later guard work and local HTTP verification.
- Refresh-token issuance is not included yet; the curriculum's final token envelope will be completed in the refresh-token checkpoint.
- Phase 3 sign-off remains outstanding, as previously recorded.

### Next action

Pull `phase4/checkpoint-2-login-access-tokens`, run the commands in `docs/phase4-checkpoint-2.md`, inspect the token claims/signature, and report failures before proceeding to Checkpoint 3.


## Checkpoint — Phase 4 checkpoint 3: JWT validation and authentication guard

### Scope

Implemented on `phase4/checkpoint-3-jwt-auth-guard`: verify the short-lived HS256 access tokens issued in checkpoint 2; protect routes by default; mark registration and login public; expose verified identity through `@CurrentUser()`; and add `GET /api/v1/auth/me`.

### Implemented

- Extended `AccessTokenService` with strict three-part JWT parsing, HS256-only algorithm enforcement, HMAC signature verification using `timingSafeEqual`, and issuer/audience/issued-at/expiry/required-claim validation.
- Added a global `JwtAuthGuard` through `APP_GUARD`. It reads `Authorization: Bearer`, attaches verified claims to `request.user`, and responds with 401 plus `WWW-Authenticate: Bearer` when credentials are missing or invalid.
- Added `@Public()` metadata and used `Reflector.getAllAndOverride` to allow public handler/controller metadata to bypass the global guard.
- Added `@CurrentUser()` to expose the verified token identity to the route handler.
- Added `GET /api/v1/auth/me`, which reloads an active user using both the token subject and organization claims and returns an explicit safe profile mapping.
- Added bearer-token Swagger documentation, HTTP examples, ADR 0001, checkpoint notes, and focused tests for token validation, guard behavior, and current-user lookup.
- No new runtime dependency was introduced. The decision to extend the existing Node crypto JWT implementation instead of adding Passport/JWT packages is documented in `docs/adr/0001-access-token-validation.md`.

### Verification status

- Source changes and focused test files have been written to the feature branch.
- No local tests, lint, type-check, formatting check, build, E2E suite, database-backed test, or live HTTP request was executed in this remote editing session.
- Do not mark Checkpoint 3 tested or demonstrated until the local commands and HTTP scenarios in `docs/phase4-checkpoint-3.md` pass.
- Existing project/task routes still use their temporary `X-Org-Id` context. Role guards, `@Roles()`, ownership policies, refresh-token rotation, logout, and rate limiting remain later checkpoint scope.
- Phase 3 remains not formally signed off.

### Next action

Pull this branch locally and run the complete verification commands in `docs/phase4-checkpoint-3.md`. Review the verifier and guard behavior, then exercise `GET /auth/me` with missing, valid, tampered, and expired tokens.


## Checkpoint — Phase 4 checkpoint 4: refresh tokens, rotation, reuse detection, logout

### Scope

Implemented the refresh-token lifecycle on `phase4/checkpoint-4-refresh-token-rotation`. The learner subsequently merged Checkpoint 4 into `main` and reports that local verification passed.

### Implemented

- Added the `refresh_tokens` entity and forward-only migration. The migration is registered in the CLI DataSource and both PostgreSQL test DataSources.
- Added refresh JWT signing and verification with a separate `JWT_REFRESH_SECRET`, HS256 pinning, signature verification with `timingSafeEqual`, issuer/audience/expiry validation, and SHA-256 token hashing.
- Added refresh-secret validation (minimum 32 characters, distinct from the access secret) and a seven-day default refresh TTL.
- Registration now stores its initial refresh session in the same transaction as the organization and first administrator. Login creates a new refresh family and persists only the token hash.
- Added `POST /auth/refresh`: it conditionally marks the presented token used and inserts the replacement in one transaction.
- Added reuse detection and family-wide revocation. A failed conditional update is handled after the rotation transaction commits, so family revocation cannot be rolled back by throwing inside that transaction.
- Added `POST /auth/logout`, which revokes the family and returns 204 for malformed, unknown, or already-revoked tokens.
- Updated auth response DTOs, Swagger metadata, HTTP examples, checkpoint documentation, and ADR 0002.
- Added focused tests for token signing/verification, registration/login session issuance, rotation, replay, concurrent-update loss handling, and logout.
### Verification status and evidence gaps

- The learner reports that local verification passed and that Checkpoint 4 has been merged into `main`.
- This progress entry records learner-reported local verification; exact command output and individual acceptance-criterion evidence were not supplied here, so no specific command results or AC demonstrations are asserted.
- Phase 3 remains not formally signed off.

### Next action

Proceed to Phase 4 Checkpoint 5: role-based access control and resource ownership. Create a feature branch from the updated `main` after agreeing the implementation plan.

## Checkpoint — Phase 4 checkpoint 5: RBAC and resource ownership

### Scope

Implemented on `phase4/checkpoint-5-rbac-ownership` (build stage only). Role-based authorization, resource ownership policies, task creator attribution, and JWT-derived tenant identity for the existing project/task endpoints. User-management redesign, last-admin protection, rate limiting, and the lifecycle probe remain later Phase 4 work.

### Implemented

- Added `@Roles(...roles)` metadata (`src/auth/roles.decorator.ts`, `ROLES_KEY` via `SetMetadata`) and a global `RolesGuard` (`src/auth/roles.guard.ts`) registered through `APP_GUARD` immediately after `JwtAuthGuard`. It uses `Reflector.getAllAndOverride` for `@Public()` and role metadata (handler before controller), allows public and metadata-free routes, and returns 403 for insufficient role.
- Replaced `X-Org-Id`/`@OrgId()` on all project and task routes with the verified `@CurrentUser()` identity (`org`, `sub`, `role`); deleted `org-id.decorator.ts`. Swagger no longer advertises the header.
- Applied the RBAC matrix with `@Roles`: project create/update ADMIN/MANAGER, project delete ADMIN, bulk task creation ADMIN/MANAGER; reads and single-task creation open to all authenticated roles.
- Added pure task ownership policies (`src/tasks/tasks.policy.ts`): `canModifyTask` (ADMIN/MANAGER any; MEMBER creator-or-assignee) and `canDeleteTask` (ADMIN/MANAGER any; MEMBER creator only), enforced in `TasksService` after the organization-scoped lookup (cross-tenant 404, same-tenant unauthorized 403). Members also cannot change `assigneeId`.
- Added forward-only migration `1797417000000-TaskCreatorAttribution`: nullable `tasks.created_by_id` with a simple FK to `users(id)` `ON DELETE SET NULL` (nulls only `created_by_id`, never `organization_id`); registered in the CLI, schema-integration, and repository-test DataSources. `createdById` flows through the task domain type, both repositories, and the entity; it is excluded from `TaskPatch`, never accepted from request bodies, set from the verified `sub` on create/bulk-create, and not exposed in responses.
- Added/updated tests: `RolesGuard` and task-policy unit specs, service/controller spec updates and ownership cases, a new HTTP RBAC e2e suite (`test/phase4-rbac.e2e-spec.ts`) covering the matrix, guard-before-pipe precedence, tenant isolation, forged headers, and legacy null-creator tasks, plus schema-integration creator cases. Existing e2e suites now send per-organization bearer tokens instead of `X-Org-Id`.
- Added `docs/phase4-checkpoint-5.md` documenting the architecture, guard order, metadata semantics, 401/403/404 rules, and the migration.

### Verification status

- **Implemented and tested.** Format, lint, type-check, build, PostgreSQL-enabled unit/integration tests (38 files, 326 tests), PostgreSQL-enabled E2E tests (7 files, 45 tests), and `git diff --check` passed. Audit repairs added RolesGuard defense in depth, active/same-tenant creator validation, a tenant-safe composite creator FK, missing RBAC coverage, and updated documentation. The checkpoint is not demonstrated or signed off.
- Phase 3 remains not formally signed off.

### Next action

Review the repaired uncommitted changes, then proceed to `/commit`. Do not treat this as Phase 4 sign-off.

> Reconciliation (2026-12-18): Checkpoint 5 was in fact merged into `main` via PR #17 (merge commit `db3f2f9`). The "ready for commit review" wording above predates that merge and is kept as history.

## Checkpoint — Phase 4 checkpoint 6: user management, last-admin protection, rate limiting, lifecycle

### Scope

Implemented on `phase4/checkpoint-6-user-management-rate-limiting` (build stage). Tenant-scoped user management, transaction-safe last-admin protection, IP rate limiting on register/login/refresh, and the temporary lifecycle probe with evidence capture and removal. Phase 5 observability and Phase 6 Redis limiting are out of scope.

### Implemented

- Added `src/users/` feature (controller, service, mapper, DTOs, types) with a `UsersRepository` abstraction bound to PostgreSQL in production (`PostgresUsersRepository`) and in-memory for fast tests (`InMemoryUsersRepository`), following the Projects/Tasks pattern; extended `UnitOfWork` transaction repositories with `users`.
- Endpoints: `POST /users` (ADMIN, 201), `GET /users` and `GET /users/:userId` (any role, tenant-scoped, paginated list), `PATCH /users/:userId/role` (ADMIN, 200) — the four Users endpoints of curriculum Appendix A. Safe explicit response DTOs; email normalized; password hashed with the existing Argon2id `PasswordHasher` (now exported from `AuthModule`); duplicate email → 409.
- Last-admin rule in `UsersService.changeRole` inside `UnitOfWork.run`: pessimistic organization-row lock, tenant-scoped target load (404), active-admin count in the same transaction, 409 when demoting the last active ADMIN. Inactive ADMINs do not count.
- `POST /organizations` confirmed absent from the repository (nothing to remove); an e2e test asserts 404.
- Rate limiting with `@nestjs/throttler` v6: `AUTH_RATE_LIMIT_MAX` (default 10) and `AUTH_RATE_LIMIT_WINDOW_SECONDS` (default 60) validated in `src/config/env.validation.ts` and added to `.env.example`; `ThrottlerGuard` registered as `APP_GUARD` after `JwtAuthGuard`/`RolesGuard`; only register/login/refresh are throttled (`@SkipThrottle()` everywhere else); 429 carries `Retry-After`. In-memory per-process storage (Phase 6 moves to Redis). No proxy trust configured, so `req.ip` cannot be spoofed via `X-Forwarded-For`.
- Lifecycle probe was implemented temporarily, run, and removed; actual captured output is preserved in `docs/evidence/phase4-lifecycle-probe.md` and matched curriculum §4.2.
- Added `docs/phase4-checkpoint-6.md`, `docs/http/phase4-users.http`, and tests: users service/mapper specs, `test/phase4-users.e2e-spec.ts`, `test/phase4-rate-limit.e2e-spec.ts`, and opt-in `test/last-admin.integration.spec.ts`.

### Verification status

- **Implemented only** (build stage). Focused checks run while fixing breakage: `npm run type-check` passed; users unit specs 15 passed; users + rate-limit e2e passed; the probe run's e2e config executed 9 files / 40 tests passed. The formal `/test` stage (full format/lint/unit/e2e/build, PostgreSQL integration run) has not yet been performed for this checkpoint, so nothing here is marked tested or demonstrated.
- AC4.7 (last-admin) and AC4.9 (11th login → 429) are implemented but not demonstrated until `/test` runs the full suite and the opt-in PostgreSQL concurrency spec. AC4.8 (lifecycle evidence attached, probe removed) has evidence on file.
- Phase 4 is not complete or signed off. Checkpoint 7 remains.
- Phase 3 remains not formally signed off.

### Next action

Run `/test` on `phase4/checkpoint-6-user-management-rate-limiting`, including the opt-in PostgreSQL last-admin concurrency spec against the test database.

> Reconciliation (2026-12-18): that `/test` run was subsequently performed and passed in full (345 unit/integration + 56 E2E, PostgreSQL-backed), and Checkpoint 6 was merged via PR #18 (`d669d24`). The "implemented only" wording above is superseded; no viva/sign-off is implied.

## Checkpoint — Phase 4 checkpoint 7: security drills and phase-wide verification

### Scope

Implemented on `phase4/checkpoint-7-security-drills` (build stage). Verification/evidence checkpoint over the merged Checkpoint 1–6 implementation: AC4.1–AC4.11 audit, missing-drill suites, ADR accuracy fix, Argon2 benchmark, final-verification matrix, and viva study guide. No production behaviour changes; no Phase 5/6/7 work.

### Implemented

- Added `test/phase4-token-rejection.e2e-spec.ts` (AC4.2 HTTP variants: expired, tampered payload/signature, `alg: none`, refresh-secret-signed, refresh-as-access, wrong iss/aud — each 401 + `WWW-Authenticate: Bearer`).
- Added `test/phase4-sensitive-data.e2e-spec.ts` + `test/support/fake-auth-data-source.ts` (AC4.1 byte-identical login failures and inactive rejection over HTTP; AC4.4 over-posting creates nothing; AC4.10 deep scan of serialized bodies — no `passwordHash`/`tokenHash`/`password` keys, issued tokens only in token-issuing responses).
- Added `test/phase4-rate-limit-defaults.e2e-spec.ts` (AC4.9: default-config 11th login → 429 + `Retry-After`) and rate-limit default/rejection cases in `src/config/env.validation.spec.ts`.
- Corrected two stale lines in `docs/adr/0001-access-token-validation.md` (public-route list; refresh re-reads user and requires active).
- Added `docs/phase4-final-verification.md` (AC4.1–AC4.11 matrix with implementation/test/command/result/status per criterion, architectural audit, findings) and `docs/phase4-viva-study-guide.md` (V4.1–V4.12 with exact curriculum wording and ★ markers).

### Verification status

- **Implemented and tested.** Full CI-shaped run on this branch with PostgreSQL (Compose, `taskflow_test`, serial): format check (after reformatting one new spec), lint, type-check, build all pass; `npm test` 41 files / 347 tests passed (includes `last-admin.integration.spec.ts` concurrency proof); `npm run test:e2e` 12 files / 74 tests passed; `npm run auth:benchmark` median 31.9 ms (19 MiB, t=2, p=1, 32-byte — below the curriculum's ~100–300 ms band on this fast host; parameters unchanged, deviation recorded in the verification doc); `git diff --check` passed.
- AC4.1–AC4.11 are recorded as demonstrated in `docs/phase4-final-verification.md` on the strength of the tests/drills above. That is evidence for the criteria, **not** a Phase 4 sign-off: hosted CI for this branch was not checked, and the learner viva (V4.1–V4.12) has not been taken.
- Findings: no Critical or open Important findings. Minor: ADR staleness (fixed), Argon2 timing vs target band (recorded, parameters unchanged), pre-existing `process.env` in the TypeORM CLI data-source file (recorded).
- Phase 3 remains not formally signed off.

### Next action

The learner subsequently reviewed the final evidence and explicitly declared Phase 4 signed off. The mentor viva is deferred to the learner's own timing; this historical checkpoint note is superseded by the current position at the top of this file.

## Phase 5 — Observability and error handling (implemented on `phase5-observability`, not signed off)

Learner direction for this phase: implement the whole phase on a separate
branch in one pass (with in-between verification runs), then open a PR,
rather than checkpoint-by-checkpoint pauses. Decisions confirmed before
implementation: validation failures are all 400 `VALIDATION_FAILED`
(the Phase 2 nested-error 422 rule is retired); assignee-not-in-org is a
service check returning 422; request context uses raw
`AsyncLocalStorage`; RxJS `timeout()` is deliberately not used in
production interceptors (it does not cancel handler/DB work).

### Implemented

- Structured logging with `nestjs-pino` (`pino`, dev `pino-pretty`):
  `LoggerModule.forRootAsync`, redaction for authorization/cookie/
  set-cookie and password/refreshToken/accessToken body fields,
  level-by-status completion logs (5xx error, 4xx warn), pretty output
  only when `NODE_ENV=development`, `bufferLogs: true` and
  `app.useLogger()` in the shared `configureApp`.
- Request-id middleware (first in `configureApp`): inbound
  `X-Request-Id` accepted only for `^[A-Za-z0-9._-]{8,64}$`, otherwise a
  UUID v4 is generated; the id is in AsyncLocalStorage, on the request,
  and on the response header for every status including 401/404/429/500.
  `JwtAuthGuard` populates `userId`/`orgId` in the context and binds
  them to the pino request logger from verified claims only.
- Error Envelope v2: `AppException` base + catalog subclasses, global
  filter via `APP_FILTER` (TypeORM/pg `23505`/`23503` and
  `EntityNotFoundError` mapping, body-parser plain-object mapping,
  HttpException fallback table, sanitized generic 500, headers-sent
  guard). All service/guard/pipe throw sites migrated. ValidationPipe
  details use dotted paths (`tasks.1.title`). The Phase 3/4
  email-unique service try/catch blocks are deleted (C5.5); the filter
  owns persistence mapping, with public field names from an internal
  allowlist (no constraint names or tenant columns leak).
- `TimingInterceptor` (monotonic clock, `Server-Timing` on success and
  error, `slow request` warn over `SLOW_REQUEST_THRESHOLD_MS`) and
  `LoggingInterceptor` (debug start/end, no bodies, no error logging),
  both via `APP_INTERCEPTOR`.
- Dev/test-only diagnostics routes (`/api/v1/diagnostics/{error,
  non-error,slow}`), absent when `NODE_ENV=production`.
- Env: `LOG_LEVEL` (default `info`) and `SLOW_REQUEST_THRESHOLD_MS`
  (default `500`) validated fail-fast; `.env.example` updated.
- Docs: `docs/http/phase5.http` (one request per catalog row/edge
  case) and `docs/phase5-observability.md` (architecture, envelope,
  redaction policy, AC5.8 rollout paragraph, verification steps).
- Existing tests updated for the intentional error-shape change only;
  assignee fixtures now seed real users. New coverage:
  `src/common/observability/request-id.middleware.spec.ts`,
  `src/common/errors/global-exception.filter.spec.ts`,
  `src/common/interceptors/interceptors.spec.ts`,
  `test/phase5-observability.e2e-spec.ts`.

### Verification (recorded as run)

- `npm run type-check`, `npm run lint`, `npm run format:check`,
  `npm run build`: pass.
- `npm test`: pass (38 files passed, 6 skipped; 315 tests passed,
  52 skipped).
- `npm run test:e2e`: pass (12 files passed, 1 skipped; 68 tests
  passed, 18 skipped).
- Postgres-gated verification (throwaway local PG 18 cluster on
  `taskflow`/`taskflow_test`, migrations applied): full serial unit
  run 44 files / 367 tests pass; full serial E2E run 13 files / 86
  tests pass (includes `postgres-api.e2e-spec.ts`).
- Production drill (`NODE_ENV=production`, compiled `dist/main.js`):
  register -> create project -> create task -> invalid transition,
  all under one `X-Request-Id` — 5 log lines share the id (service
  events + completions), all carrying `userId`/`orgId`; duplicate
  project key returned 409 CONFLICT with `details[0].field = key`
  (AC5.5 via the filter); `/diagnostics/error` returned the 404
  envelope in production (C5.10); wrong-password login, correct
  login, and refresh rotation leaked no sentinel password or token
  strings into any log line (AC5.2); all 88 stdout log lines parsed
  as JSON with empty stderr (AC5.3).

### Not done / not claimed

- Phase 5 is **not signed off**: acceptance evidence, green hosted CI
  on the PR, and the Phase 5 viva (V5.1–V5.10) remain outstanding.
- `SERVICE_UNAVAILABLE` (503) is catalogued with no throw site (no
  current path represents a dependency being unavailable).

## Checkpoint — Phase 6 Checkpoint 1: Redis infrastructure and configuration (2026-12-23)

### Scope

Infrastructure and configuration only, on `phase6/checkpoint-1-redis-infrastructure` (branched from latest `origin/main`, tracking its remote branch; changes left uncommitted for review). No CacheService, CacheKeys, statistics endpoint, cache-aside/invalidation, stampede protection, domain events/EventEmitter, BullMQ, notification workers/jobs, EmailSender, notification log, Redis-backed rate limiting, schema, authentication, or API-response changes. The in-memory `@nestjs/throttler` limiter is unchanged. Full detail: `docs/phase6-checkpoint-1.md`.

### Implemented

- `compose.yaml`: separate `redis-cache` (`redis:7.4-alpine`, host 6379, `allkeys-lru`, no volume — cache data is disposable) and `redis-queue` (`redis:7.4-alpine`, host 6380, `noeviction`, append-only on the `taskflow-redis-queue-data` named volume) services with distinct container names and `redis-cli ping` healthchecks. Separate instances are required because `maxmemory-policy` is per-instance: cache must evict, queue must never silently evict jobs.
- `src/config/env.validation.ts`: required `REDIS_URL` / `QUEUE_REDIS_URL` (`redis://`/`rediss://` with hostname, values redacted in errors like `DATABASE_URL`), plus `CACHE_TTL_SECONDS` (default 60), `QUEUE_ATTEMPTS` (default 5), and `QUEUE_BACKOFF_MS` (default 2000), each an integer ≥ 1. `.env.example` updated to match.
- `src/redis/` (`redis.constants.ts`, `redis.types.ts`, `redis.module.ts`): `RedisModule` creates two lazy ioredis clients (`ioredis@5.11.1`, the only new dependency) behind `CACHE_REDIS_CLIENT` / `QUEUE_REDIS_CLIENT` tokens from validated `ConfigService` values. Options verified against the installed types: `lazyConnect` (startup never blocks on Redis), `connectTimeout`/`commandTimeout` 5s, `maxRetriesPerRequest` 3, bounded retry strategy (≤5 attempts), connection names. `RedisLifecycleService` logs connection errors by role and error code only (never URLs) and closes both clients on module destroy (graceful `quit` when connected, `disconnect` otherwise). The module exports only the two tokens for future Cache/Queues modules (C6.1); no feature service injects them and there are no module-level singletons. `AppModule` imports `RedisModule`.
- Tests: Phase 6 cases in `src/config/env.validation.spec.ts` (missing/invalid/malformed URLs for both variables, valid `redis://`/`rediss://`, all defaults and below-minimum rejections, Redis credential redaction), `src/redis/redis.module.spec.ts` (factory options, bounded retries, lifecycle quit/disconnect/fallback, sanitized error logging, distinct providers closing on module destroy), and opt-in `test/redis.integration.spec.ts` (skipped unless both `REDIS_INTEGRATION_TEST_URL` and `QUEUE_REDIS_INTEGRATION_TEST_URL` are set). `test/setup-env.ts` gained lazy placeholder URLs so fast suites need no Redis server.
- Docs: `README.md` "Local Redis (Phase 6)" section, `docs/phase6-checkpoint-1.md`, and this entry.

### Verification (actually run, 2026-12-23)

- `npm run type-check`, `npm run lint`, `npm run format:check`, `npm run build`: pass.
- `npm test`: pass (39 files passed, 7 skipped; 332 tests passed, 53 skipped). `npm run test:e2e`: pass (12 files passed, 1 skipped; 74 tests passed, 18 skipped).
- `docker compose config` lists `postgres`, `redis-cache`, `redis-queue`; `docker compose up -d redis-cache redis-queue` reached `healthy` for both; `CONFIG GET maxmemory-policy` returned `allkeys-lru` (cache) and `noeviction` (queue); both answered `PONG`.
- Opt-in integration test with both test URLs set: 1 passed (PING and policy read-back through the Nest providers; both clients reach `end` after module close).
- Compiled boot drill (`node dist/main.js`): Nest started and served HTTP (404 envelope for the nonexistent `/api/v1/health` route). Missing-`REDIS_URL` drill: exit 1 with redacted configuration errors.

### Not done / not claimed

- Checkpoint 1 is **implemented and locally tested only**: no Phase 6 acceptance criterion is marked demonstrated, and neither the checkpoint nor Phase 6 is signed off. No viva taken.
- Existing local `.env` files must add `REDIS_URL` and `QUEUE_REDIS_URL` (`.env.example` updated; git-ignored `.env` untouched).
- The cache instance sets no `maxmemory` ceiling yet, so `allkeys-lru` engages only under configured memory pressure; the budget belongs to the caching checkpoint.
- Phase 5 remains **not signed off** (see its section above); this checkpoint proceeded at explicit learner instruction.
- Host Node is v26 while `.nvmrc` pins 24.14.0; all checks above passed on the host Node. Unrelated; left unchanged.

### Next action

Learner reviews the uncommitted changes on `phase6/checkpoint-1-redis-infrastructure` (suggested commit: `feat(phase-6): add Redis infrastructure`), updates the local `.env`, and explicitly authorizes Checkpoint 2 before any caching work begins.

## Checkpoint — Phase 6 Checkpoint 2: CacheService and project statistics (2026-12-23)

### Scope

Cache-aside caching for one resource plus PostgreSQL aggregation, on `phase6/checkpoint-2-cache-service` (branched from Checkpoint 1 commit `34e0944`; changes left uncommitted for review). No invalidation on mutations, event-driven invalidation, single-flight, distributed locking, TTL jitter, comprehensive Redis failure/timeout handling, stampede protection, BullMQ/workers/notifications, or Redis-backed rate limiting. Full detail: `docs/phase6-checkpoint-2.md`.

### Implemented

- `src/cache/` — `CacheModule` (imports Checkpoint 1 `RedisModule`, exports only `CacheService`, reuses the existing `CACHE_REDIS_CLIENT`), `CacheService.getOrSet` (HIT without running the loader; MISS runs loader, stores JSON with `EX` TTL; corrupt entries treated as misses; `undefined`/unserialisable results never stored; invalid TTL/key rejected with `RangeError`; minimal `BYPASS` when the Redis read throws) and `del(...keys)`, plus centralised `CacheKeys.projectStatistics` producing `project-stats:v1:{orgId}:{projectId}`.
- `GET /api/v1/projects/:projectId/stats` in `ProjectsController`/`ProjectsService`: verified-token org only; database ownership check via the existing org-scoped `ProjectsRepository.findById` runs before any cache access on every request (cross-tenant or missing project → existing 404, no cache read, no `X-Cache` header); TTL from validated `CACHE_TTL_SECONDS` via `ConfigService`; controller sets `X-Cache` from the returned status (never hardcoded) and returns the bare statistics DTO (`totalTasks`, `todo`, `inProgress`, `inReview`, `done` mapped from the existing `TASK_STATUSES`).
- `TasksRepository.getProjectStatistics` with PostgreSQL conditional aggregation (`COUNT(*) FILTER (WHERE status = …)`, statuses bound as parameters, `CAST AS int` + defensive numeric conversion, both org and project predicates) — no task rows are loaded or counted in application memory; the in-memory repository implements the same contract for fast tests. Empty projects return all-zero counts.
- Tests/docs: `src/cache/cache.service.spec.ts`, `src/cache/cache-keys.spec.ts`, statistics cases in `src/projects/projects.service.spec.ts`, `test/phase6-project-statistics.e2e-spec.ts` (fast, fake Redis via `test/support/fake-cache-redis.ts` wired in `test/test-app.ts`), opt-in `test/project-statistics.integration.spec.ts` (PostgreSQL-gated like the other repository suites), `docs/phase6-checkpoint-2.md`, `docs/http/phase6.http`, README statistics-cache section. No new dependencies; no schema changes.

### Verification (actually run, 2026-12-23)

- `npm run type-check`, `npm run lint`, `npm run format:check`, `npm run build`: pass.
- `npm test`: pass (41 files passed, 8 skipped; 352 tests passed, 56 skipped). `npm run test:e2e`: pass (13 files passed, 1 skipped; 78 tests passed, 18 skipped), including MISS→HIT with the stored tenant key verified and cross-tenant 404 against a warm cache.
- Opt-in PostgreSQL integration (`DATABASE_TEST_URL` pointing at `taskflow_test`, serial): 3 passed — per-status aggregate counts, all-zero empty project, org+project scoping.
- Fast suites use the fake cache Redis client; no real Redis was required for this checkpoint's checks.

### Not done / not claimed

- Checkpoint 2 is **implemented and locally tested only**: no Phase 6 acceptance criterion is marked demonstrated, and neither the checkpoint nor Phase 6 is signed off. No viva taken.
- Statistics can be stale for up to `CACHE_TTL_SECONDS` after mutations (invalidation is Checkpoint 3), concurrent misses can stampede the loader, and the `BYPASS` path has no timeout/circuit behaviour yet (all Checkpoint 3 scope).
- Every stats request pays one indexed ownership read, including hits — deliberate, so a cache hit never bypasses tenant authorisation.
- Phase 5 remains **not signed off**.

### Next action

Learner reviews the uncommitted changes on `phase6/checkpoint-2-cache-service` and explicitly authorizes Checkpoint 3 (invalidation, stampede protection, TTL jitter, comprehensive fail-open) before any of that work begins.

> Reconciliation (2026-12-24): Checkpoint 2 was subsequently merged into `main` via PR #22 (merge commit `41a5a36`). No Checkpoint 3 work is present on `main`; Checkpoint 4 below was instructed directly and introduces event-driven invalidation without any prior direct invalidation calls to remove.

## Checkpoint — Phase 6 Checkpoint 4: domain events and event listeners (2026-12-24)

### Scope

Domain-event infrastructure and the cache invalidation listener, on `phase6/checkpoint-4-domain-events` (branched from latest `origin/main`; changes left uncommitted for review, not pushed). No BullMQ, notification queues/processors, email sending, notification idempotency, or Redis-backed rate limiting. Full detail: `docs/phase6-checkpoint-4.md`.

### Implemented

- Installed `@nestjs/event-emitter@12.0.4` (only new dependency; peer range covers Nest 12) and registered `EventEmitterModule.forRoot({ global: true })` in `AppModule`. Services inject `EventEmitter2` directly; no `any`.
- `src/events/domain-events.constants.ts` centralises the six event names (`task.created`, `task.updated`, `task.deleted`, `task.assigned`, `project.archived`, `project.deleted`); `src/events/domain-events.types.ts` defines typed immutable payloads (shared `orgId`/`requestId`/`occurredAt` base plus per-event ids, and `TaskChanges` before/after pairs for `status`, `priority`, `assigneeId`, `dueDate`).
- `TasksService` emits post-commit: `task.created` after the create transaction resolves (once per task after a bulk batch commits), `task.updated` with actual before/after changes after a successful write (never for no-ops), `task.assigned` only when the assignee changes to a non-null user (`assignedById` = actor id), and `task.deleted` only after a successful delete. `ProjectsService` emits `project.archived` only on an actual transition into ARCHIVED and `project.deleted` after its delete transaction commits (emission moved outside the `UnitOfWork` callback). Neither service gained a `CacheService` dependency.
- `CacheInvalidationListener` (registered in `CacheModule`) deletes the tenant-scoped `project-stats:v1:{orgId}:{projectId}` key on task create/delete, status-changing task updates, project archival, and project deletion; priority/assignee-only updates correctly skip invalidation. Listener failures are caught and warn-logged with event name and ids only (no payloads/secrets), and service emit helpers additionally catch synchronous listener throws — a listener failure cannot fail a committed operation. No previous direct invalidation calls existed to remove (verified by search).
- Tests: 11 new task-event cases and 5 project-event cases in the service specs (payload correctness, no emission on transaction failure/no-op/unassign/re-archive, bulk behaviour, post-commit ordering, listener-throw tolerance), 6 listener cases for invalidation routing and failure isolation, and the statistics E2E suite updated to prove mutation → invalidation → fresh MISS → HIT. `README.md` statistics section updated.

### Verification (actually run, 2026-12-24)

- `npm run type-check`, `npm run lint`, `npm run format:check`, `npm run build`: pass.
- `npm test`: pass (42 files passed, 8 skipped; 374 tests passed, 56 skipped). `npm run test:e2e`: pass (13 files passed, 1 skipped; 78 tests passed, 18 skipped).

### Not done / not claimed

- Checkpoint 4 is **implemented and locally tested only**: no Phase 6 acceptance criterion is marked demonstrated, and neither the checkpoint nor Phase 6 is signed off. No viva taken.
- Delivery is in-process/at-most-once for the current listener; a process death between commit and listener execution leaves the entry to expire by TTL. Durable delivery belongs to the later BullMQ checkpoint.
- `task.assigned` covers assignment changes via update only (creation-time assignees ride on `task.created` facts); title/description-only updates emit `task.updated` with an empty `changes` subset.
- Phase 5 remains **not signed off**.

### Next action

Learner reviews the uncommitted changes on `phase6/checkpoint-4-domain-events` and decides the next Phase 6 checkpoint (notifications/BullMQ or the remaining Checkpoint 3 resilience items) before any of that work begins.

> Reconciliation (2026-12-29): Checkpoint 4 was subsequently merged into `main` via PR #23 (merge commit `c5b4f24`). Checkpoint 3 remains outstanding and not complete.

## Checkpoint — Phase 6 Checkpoint 5: BullMQ and job producers (2026-12-29)

### Scope

BullMQ producer infrastructure only, on local branch `phase-6/checkpoint-5-bullmq-job-producers` (branched from latest `origin/main` at `c5b4f24`; not pushed, changes uncommitted for review). No worker/processor, fake EmailSender, notification idempotency log, Redis-backed rate limiting, or Checkpoint 3 resilience work. Full detail including BullMQ concept explanations: `docs/phase6-checkpoint-5.md`.

### Implemented

- Installed `bullmq@6.9.5` (only new dependency). The `@nestjs/bullmq` wrapper was deliberately not used: its queue registration accepts only connection options, which would force a second Redis connection; BullMQ's `ConnectionOptions` accepts an ioredis instance, so a Nest provider factory registers the queue over the existing Checkpoint 1 queue client with no duplicate infrastructure.
- `src/notifications/` — `NotificationsModule` provides the `notifications` BullMQ `Queue` (`NOTIFICATIONS_QUEUE` token) over `QUEUE_REDIS_CLIENT` plus a lifecycle closer; `NotificationsProducer` subscribes to the Checkpoint 4 `task.assigned` domain event and enqueues typed `task-assigned` jobs (tenant-scoped minimal payload: org/task/assignee/assigner ids, requestId, occurredAt) with attempts/backoff from validated `QUEUE_ATTEMPTS`/`QUEUE_BACKOFF_MS` config. No changes to Tasks/Projects services.
- Enqueue failures are caught and warn-logged (event + org/task ids + error name/message only) so committed operations never fail because Redis is unavailable; a lost enqueue loses that notification (outbox pattern deferred, documented).
- Tests/docs: producer unit spec (payload mapping, config-driven attempts/backoff, failure isolation), opt-in real-Redis integration suite (`test/notifications-queue.integration.spec.ts`, gated on `QUEUE_REDIS_INTEGRATION_TEST_URL`, boots a real Nest app because `@OnEvent` subscriptions register at app init), fake queue wired into `test/test-app.ts`, checkpoint doc, README producer note. Noted for the worker checkpoint: BullMQ blocking connections need `maxRetriesPerRequest: null`, so the future worker must create its own connection rather than reuse the bounded producer client.

### Verification (actually run, 2026-12-29)

- `npm run type-check`, `npm run lint`, `npm run format:check`, `npm run build`: pass.
- `npm test`: pass (43 files passed, 9 skipped; 378 tests passed, 57 skipped). `npm run test:e2e`: pass (13 files passed, 1 skipped; 78 tests passed, 18 skipped).
- Opt-in real-Redis integration against Compose `redis-queue`: 1 passed — `task.assigned` produced exactly one job with expected name, payload, attempts 5, exponential backoff 2000; queue obliterated afterwards.

### Not done / not claimed

- Checkpoint 5 is **implemented and locally tested only**: no Phase 6 acceptance criterion is marked demonstrated, and neither the checkpoint nor Phase 6 is signed off. No viva taken.
- Jobs are produced but not consumed (no worker yet); no idempotency (duplicate events enqueue duplicate jobs); enqueue-then-crash loses notifications (no outbox yet).
- **Checkpoint 3 remains outstanding** (stampede protection, TTL jitter, comprehensive Redis fail-open/timeouts) and is explicitly not marked complete. Phase 5 remains **not signed off**.

### Next action

Learner reviews the uncommitted changes on `phase-6/checkpoint-5-bullmq-job-producers`, then decides the next checkpoint (worker/processor + fake email + idempotency, or the outstanding Checkpoint 3 resilience items) before any of that work begins.

> Reconciliation (2026-12-29): Checkpoint 5 was merged into `main` via PR #24 (merge commit `9e258fd`), and the learner then instructed completion of all remaining Phase 6 work on a separate local branch. The three sections below record that work; Checkpoint 3 is implemented there, after Checkpoint 4 in branch history but labelled by its curriculum checkpoint number.

## Checkpoint — Phase 6 Checkpoint 3: cache resilience (2026-12-29)

### Implemented

- TTL jitter in `CacheService`: effective TTL ∈ [base, base + ceil(base × 0.2)], extend-only, via exported `jitteredTtlSeconds` with an injectable random source (`CACHE_RANDOM_SOURCE`, default `Math.random`, clamped).
- Process-local single-flight: concurrent misses for one key share one loader execution and one cache write; different keys never block; the in-flight entry is removed on success and on failure. Cross-process limitation documented.
- Comprehensive fail-open: Redis read failures warn-log and serve loader values as `BYPASS`; write failures warn-log and still return the value; all commands bounded by Checkpoint 1 client timeouts/retries; recovery to normal HIT/MISS proven.

### Verification

- Unit: jitter exact/bounds values, 5-way concurrent miss → one loader call, different keys completing independently, cleanup after failure and after success, read/write failure logging, flaky-Redis recovery.
- Opt-in real Redis (`test/cache-resilience.integration.spec.ts`): MISS→HIT, TTL within [60, 72] for base 60, delete→MISS regression, 10-way burst → one loader, dead-port BYPASS. Passed 2026-12-29.
- Status: **implemented and locally tested; not demonstrated, not signed off.**

## Checkpoint — Phase 6 Checkpoint 6: BullMQ workers and notification idempotency (2026-12-29)

### Implemented

- Dedicated worker Redis connection (`maxRetriesPerRequest: null`) built in the `NOTIFICATIONS_WORKER` factory; producer connection unchanged. `NotificationsWorkerLifecycle` logs completed/failed/error outcomes and closes the worker on shutdown.
- `NotificationsProcessor`: payload validation (malformed → `UnrecoverableError`), org-scoped task/recipient resolution (missing/inactive → unrecoverable, nothing sent), idempotency claim before send, fake-email delivery, `sent` marked only after successful send, send failures marked `failed` and rethrown for BullMQ retry. No retry loops of its own.
- Forward-only migration `1797500000000-NotificationLogs` + entity: `notification_logs` with tenant-scoped unique idempotency key `task-assigned:{orgId}:{taskId}:{assigneeId}:{occurredAt}`, statuses processing/sent/failed, stale-processing reclaim after 30s. PostgreSQL claim uses `INSERT … ON CONFLICT DO NOTHING` plus a guarded reclaim UPDATE; in-memory double mirrors semantics for fast tests.
- `EmailSender` abstraction with recording `FakeEmailSender` (attempts/deliveries inspectable, programmable failures). `UsersRepositoryModule` extracted from `UsersModule` (mirroring `TasksRepositoryModule`) so the processor avoids dragging in `AuthModule`.

### Verification

- Unit: processor success/duplicate/concurrent/failure-retry/missing-task/missing-or-inactive-user/cross-tenant/malformed cases.
- PostgreSQL integration (opt-in, serial, dedicated test DB): sent survives repository-instance restart, concurrent processors deliver once, failed→retry→sent, stale-claim reclaim, tenant-scoped keys — 5 passed.
- Real-Redis worker integration (opt-in): event → producer → queue → worker → fake sender → log `sent`; duplicate event completes without a second email — 1 passed.
- Status: **implemented and locally tested; not demonstrated, not signed off.**

## Checkpoint — Phase 6 Checkpoint 7: Redis-backed distributed rate limiting (2026-12-29)

### Implemented

- `RedisThrottlerStorage` for `@nestjs/throttler` v6: one atomic Lua script per increment on cache Redis (`throttle:`/`throttle-block:` keys, namespaced away from cache entries and BullMQ data), fixed-window + block semantics mirroring the built-in service, record times converted ms→s as v6 expects.
- `ThrottlerModule` now uses object-form config with this storage (importing `RedisModule`); limits, window, guard order, and throttled-route scope unchanged. Redis failure is fail-closed for throttled (auth) routes only — documented trade-off.

### Verification

- Unit: counting/blocking/frozen counts, two storage instances sharing one fake Redis proving cross-instance visibility, key separation, fail-closed rejection.
- Existing fast rate-limit E2E passes through the fake-backed adapter.
- Multi-instance drill (opt-in real Redis): two Nest apps sharing one store, limit 3 — A consumed, B blocked with `Retry-After`, A stayed blocked — 1 passed. Repeatable per `docs/phase6-checkpoint-7.md`.
- Status: **implemented and locally tested; not demonstrated, not signed off. Phase 6 is not signed off** (learner review + viva outstanding); Phase 5 remains not signed off.

### Next action

Learner reviews the uncommitted changes on `phase-6/checkpoints-3-6-7-remaining`, replays the documented drills (Redis/PostgreSQL integration suites, multi-instance rate-limit drill), and prepares the Phase 6 viva. Do not begin Phase 7.

## Phase 6 audit fixes (2026-12-29)

Independent audit (report-only stage) findings were then fixed at learner direction, on the same uncommitted branch:

- **Critical:** compiled artifact crashed on boot under plain Node (`import { EventEmitter2 } from 'eventemitter2'` is not a detectable named ESM export; masked by Vitest interop). Imports switched to `@nestjs/event-emitter` in both services and specs; verified by building and booting `dist/main.js` (serves 401 unauthenticated as expected) — this pattern originated in Checkpoint 4 on `main`, where the same one-line fix is still needed.
- **Creation-time assignment now notifies:** `task.assigned` also emitted on single/bulk create when assignee is non-null (manual audit had shown creation produced no notification).
- **Stale-assignee suppression** in the processor, CR/LF title sanitisation, status-guarded `markSent`/`markFailed`, entity precision alignment.
- **Cache invalidation race fixed:** per-key invalidation epoch prevents an in-flight loader from storing over a concurrent `del()`.
- **Job retention bounded** (`removeOnComplete` 1000 / `removeOnFail` 5000) on the noeviction queue Redis.
- **Standalone worker:** `src/worker-main.ts` + `npm run start:worker` (application-context bootstrap, no HTTP listener), verified consuming a directly enqueued job; worker close bounded at 10s with warn-logging.
- **Retry evidence added:** real-Worker integration proving BullMQ retries a failing send to exhaustion and retains the failed job with the log `failed`.

Re-verified after fixes: type-check, lint, format, build, boot smoke (API + standalone worker), focused unit suites, PostgreSQL notification-logs + schema integrations, and sequential real-Redis suites (producer, worker, worker-retry, cache-resilience, distributed rate limit). Nothing was committed or pushed; Phase 6 remains not signed off and Phase 5 remains not signed off.


## Phase 7 branch work — 2026-12-30

The Phase 6 CI fix was merged to main in PR #26 (merge commit
28be701e229c49fb836cc576163481e0cedb61ea). The learner explicitly requested
that Phase 7 implementation begin on a separate remote branch without merging.

- Branch: phase-7
- Base: main at 28be701e229c49fb836cc576163481e0cedb61ea
- Phase 6 remains not formally signed off; the learner has not completed the
  Phase 6 viva/sign-off process.
- Initial Phase 7 implementation includes health endpoints, shared OpenAPI
  document construction and generation, environment settings, Docker runtime
  configuration, production-like Compose, and CI service additions.
- Status: **partially implemented; not tested; not demonstrated; not signed off**.
- Outstanding: comprehensive unit coverage and threshold; all 12 E2E scenarios;
  Terminus integration; complete ordered graceful shutdown and drain drill;
  generated and committed OpenAPI artifact plus drift check; endpoint schema
  coverage; mutation evidence; full Docker verification; CI verification;
  complete HTTP scenario mapping and final documentation.
- The detailed implementation limitations are recorded in
  docs/phase7-implementation.md.

Do not interpret the learner's request to implement Phase 7 as formal sign-off
of Phase 6 or Phase 7.
