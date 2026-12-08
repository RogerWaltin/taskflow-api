-- Phase 3 AC3.6: compare task-feed plans before and after the two feed indexes.
-- Run only against the seeded 100k-task development database.
-- This script is transactional: DROP/CREATE INDEX changes are rolled back at the end.
-- It does not alter application data or leave the indexes changed.
--
-- Example:
--   psql "$DATABASE_URL" -v org_id="'<seeded-organization-uuid>'" -v project_id="'<seeded-project-uuid>'" -f docs/sql/phase3-index-evidence.sql
--
-- Capture the complete output. Compare scan type, actual rows, execution time,
-- shared buffer hits/reads, and sort method for each BEFORE/AFTER pair.

\set ON_ERROR_STOP on
BEGIN;

ANALYZE tasks;

DROP INDEX IF EXISTS tasks_organization_id_created_at_feed_idx;
DROP INDEX IF EXISTS tasks_organization_id_project_status_created_at_feed_idx;

\echo '=== BEFORE: first organization-wide GET /tasks page ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT task.id, project.id, assignee.id
FROM tasks AS task
INNER JOIN projects AS project
  ON project.organization_id = task.organization_id
 AND project.id = task.project_id
LEFT JOIN users AS assignee
  ON assignee.organization_id = task.organization_id
 AND assignee.id = task.assignee_id
WHERE task.organization_id = :'org_id'::uuid
ORDER BY task.created_at DESC, task.id DESC
LIMIT 21;

\echo '=== BEFORE: projectId + status filtered GET /tasks page ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT task.id, project.id, assignee.id
FROM tasks AS task
INNER JOIN projects AS project
  ON project.organization_id = task.organization_id
 AND project.id = task.project_id
LEFT JOIN users AS assignee
  ON assignee.organization_id = task.organization_id
 AND assignee.id = task.assignee_id
WHERE task.organization_id = :'org_id'::uuid
  AND task.project_id = :'project_id'::uuid
  AND task.status = 'IN_PROGRESS'
ORDER BY task.created_at DESC, task.id DESC
LIMIT 21;

CREATE INDEX tasks_organization_id_created_at_feed_idx
  ON tasks (organization_id, created_at DESC, id DESC);
CREATE INDEX tasks_organization_id_project_status_created_at_feed_idx
  ON tasks (organization_id, project_id, status, created_at DESC, id DESC);

ANALYZE tasks;

\echo '=== AFTER: first organization-wide GET /tasks page ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT task.id, project.id, assignee.id
FROM tasks AS task
INNER JOIN projects AS project
  ON project.organization_id = task.organization_id
 AND project.id = task.project_id
LEFT JOIN users AS assignee
  ON assignee.organization_id = task.organization_id
 AND assignee.id = task.assignee_id
WHERE task.organization_id = :'org_id'::uuid
ORDER BY task.created_at DESC, task.id DESC
LIMIT 21;

\echo '=== AFTER: projectId + status filtered GET /tasks page ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT task.id, project.id, assignee.id
FROM tasks AS task
INNER JOIN projects AS project
  ON project.organization_id = task.organization_id
 AND project.id = task.project_id
LEFT JOIN users AS assignee
  ON assignee.organization_id = task.organization_id
 AND assignee.id = task.assignee_id
WHERE task.organization_id = :'org_id'::uuid
  AND task.project_id = :'project_id'::uuid
  AND task.status = 'IN_PROGRESS'
ORDER BY task.created_at DESC, task.id DESC
LIMIT 21;

ROLLBACK;
