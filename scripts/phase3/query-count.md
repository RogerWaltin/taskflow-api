# N+1 query-count evidence

The curriculum requires actual SQL statement counts for the naive feed at
limit=5 and limit=50, followed by the optimized feed counts at both limits.

| Implementation | limit=5 | limit=50 | Evidence |
|---|---:|---:|---|
| Naive per-row project + assignee lookups | NOT MEASURED | NOT MEASURED | Pending PostgreSQL run |
| Joined feed query | NOT MEASURED | NOT MEASURED | Pending PostgreSQL run |

Do not replace these values with theoretical estimates. Capture the SQL log or
TypeORM query logger output from the same seeded database and environment.
