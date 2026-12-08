-- Inspect the constraints required by Phase 3.
SELECT
  conrelid::regclass AS table_name,
  conname AS constraint_name,
  pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conname IN (
  'users_email_normalized',
  'projects_key_format',
  'tasks_number_positive'
)
ORDER BY table_name, constraint_name;

-- Each statement below should fail with a CHECK violation. Run each in a
-- transaction and ROLLBACK so no invalid data can persist.
-- UPDATE tasks SET number = 0 WHERE id = '<existing-task-uuid>';
-- UPDATE projects SET "key" = 'bad-key' WHERE id = '<existing-project-uuid>';
-- UPDATE users SET email = 'MixedCase@example.com' WHERE id = '<existing-user-uuid>';
