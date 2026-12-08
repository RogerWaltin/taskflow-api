# Phase 3 database evidence

These scripts are deliberately explicit and destructive scripts require a dedicated
local PostgreSQL database. Set `DATABASE_URL` to a database whose name contains
`test` before running any destructive drill.

## Apply schema and seed

```powershell
npm run db:migrate
npm run db:seed
```

The seed is deterministic and should create the Phase 3 scale dataset: 5
organizations, 10 users per organization, 4 projects per organization, and
5,000 tasks per project (100,000 tasks total).

## Evidence still requiring a real PostgreSQL run

The SQL files in this directory are evidence collection templates, not measured
results. Run them after seeding and paste the actual output into the Phase 3 PR:

- `explain-feed.sql`: first organization-wide feed page.
- `explain-project-status.sql`: project + status filter.
- `constraints.sql`: inspect and challenge the Phase 3 CHECK constraints.
- `query-count.md`: record naive and joined/batched query counts for limit 5
  and 50. Do not invent or estimate counts.

The curriculum requires EXPLAIN (ANALYZE, BUFFERS) before and after the relevant
index is added. Use a disposable database snapshot for the "before" run; do not
drop or rewrite a committed migration on a database that contains useful data.
