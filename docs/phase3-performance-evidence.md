# Phase 3 performance evidence runbook

This runbook supports AC3.4–AC3.6. It describes how to produce evidence; it does not contain fabricated measurements. Paste the actual output into the pull request and update `docs/PROGRESS.md` only after running it against the intended database.

## Bulk rollback drill (AC3.4)

Use a dedicated test database, never the development database. The HTTP request with item 37 invalid is a **validation test**, not a transaction rollback test: validation rejects it before the service or transaction starts. It asserts HTTP 422 with the nested path `tasks.36.title` (array indices are zero-based), and confirms no rows or task numbers are consumed.

The actual AC3.4 rollback proof is `test/unit-of-work.integration.spec.ts`, test `rolls back a bulk task insert and counter update when the transaction fails`. It performs the bulk insert and counter update inside a real PostgreSQL transaction, deliberately throws afterward, and verifies that both inserted rows and the counter update are rolled back.

Run the real-database suite serially:

```powershell
$env:DATABASE_TEST_URL='postgresql://taskflow:taskflow@localhost:5433/taskflow_test'
npm run test:e2e -- --no-file-parallelism
```

The API also rejects an empty batch and batches larger than 50 with HTTP 400. A successful batch uses one multi-row INSERT inside the same UnitOfWork transaction as the project counter update.

## N+1 query-count evidence (AC3.5)

The baseline is **synthetic**, not a replay of a historical implementation: it issues one task-list query followed by one project lookup and one assignee lookup per returned task. The optimized path invokes the production `PostgresTasksRepository.findFeed`, which joins both relations in the page query. By default, the runner selects the organization with the most tasks; it fails clearly if that organization has fewer than 50 tasks. You can pass an organization UUID explicitly.

Run after applying migrations and seeding the 100k-task dataset:

```powershell
npm run db:phase3-query-count
```

Optionally pass a specific organization UUID:

```powershell
node --env-file-if-exists=.env dist/database/phase3-query-count.js <organization-uuid>
```

Record the emitted counts and selected organization's task count for limit 5 and limit 50. The synthetic baseline should grow with page size; the joined implementation should remain constant. The script measures actual SQL statements through TypeORM's query logger. Do not replace its output with theoretical counts.

## Index evidence (AC3.6)

The new forward-only migration adds:

- `tasks_organization_id_created_at_feed_idx` for the organization-wide feed order.
- `tasks_organization_id_project_status_created_at_feed_idx` for the project + status filtered feed.

After running `npm run db:migrate` and `npm run db:seed` against a disposable database containing the deterministic 100k-task dataset, run:

```powershell
psql "$env:DATABASE_URL" -v org_id=<organization-uuid> -v project_id=<project-uuid> -f docs/sql/phase3-index-evidence.sql
```

The SQL script uses a simplified relational equivalent of the feed query (rather than TypeORM's exact generated `SELECT DISTINCT` wrapper and cursor projection). It drops only the two new feed indexes inside a transaction, captures both plans with `EXPLAIN (ANALYZE, BUFFERS)`, recreates the indexes, captures the same plans again, and rolls the transaction back. Treat these plans as index-impact evidence for the same predicates, ordering, and joins, not as a byte-for-byte plan of the ORM-generated statement. The reviewer separately confirmed that the real generated feed SQL uses the organization feed index. It leaves the database's original index state unchanged. Use a database where those indexes were already applied; the rollback restores them.

Capture all four plans. Compare scan type, actual rows, execution time, shared buffer hits/reads, and sort behavior. PostgreSQL may legitimately choose a sequential scan for a small tenant or low-selectivity filter; explain the observed plan rather than claiming an index scan is always preferable.

## Evidence status

No query-count or EXPLAIN output is committed by this implementation because those measurements require running against the user's seeded PostgreSQL database. The scripts and test assertions are implementation support, not proof that AC3.4–AC3.6 have been demonstrated.
