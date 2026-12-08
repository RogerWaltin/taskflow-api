-- Run after the deterministic 100k-task seed.
-- Replace both UUIDs with seeded values.
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, number, title, status, priority, created_at
FROM tasks
WHERE organization_id = '11111111-1111-4111-8111-111111111111'
  AND project_id = '33333333-3333-4333-8333-333333333333'
  AND status = 'IN_PROGRESS'
ORDER BY number DESC
LIMIT 20;
