-- Run after the deterministic 100k-task seed.
-- Replace the organization UUID with one of the seeded organizations.
EXPLAIN (ANALYZE, BUFFERS)
SELECT
  task.id,
  task.created_at,
  task.project_id,
  task.number,
  task.title,
  task.status,
  task.priority,
  task.due_date,
  project.id,
  project.key,
  project.name,
  assignee.id,
  assignee.name
FROM tasks AS task
INNER JOIN projects AS project
  ON project.id = task.project_id
 AND project.organization_id = task.organization_id
LEFT JOIN users AS assignee
  ON assignee.id = task.assignee_id
 AND assignee.organization_id = task.organization_id
WHERE task.organization_id = '11111111-1111-4111-8111-111111111111'
ORDER BY task.created_at DESC, task.id DESC
LIMIT 21;
