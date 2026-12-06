-- Link social evaluations to the project they evaluate.
ALTER TABLE social_evaluations
  ADD COLUMN IF NOT EXISTS project_id BIGINT REFERENCES social_projects(id) ON DELETE SET NULL;


-- Preserve old evaluations and attach them automatically only when the member has exactly one project.
WITH single_project_members AS (
  SELECT user_id,MIN(project_id) AS project_id
  FROM social_project_members
  GROUP BY user_id
  HAVING COUNT(*)=1
)
UPDATE social_evaluations e
SET project_id=s.project_id
FROM single_project_members s
WHERE e.user_id=s.user_id AND e.project_id IS NULL;

-- Replace the old per-member period uniqueness with per-project period uniqueness.
ALTER TABLE social_evaluations
  DROP CONSTRAINT IF EXISTS social_evaluations_user_id_period_type_period_start_key;

CREATE UNIQUE INDEX IF NOT EXISTS social_evaluations_project_period_unique
  ON social_evaluations(user_id,project_id,period_type,period_start);

CREATE INDEX IF NOT EXISTS social_evaluations_project_idx
  ON social_evaluations(project_id,period_start DESC);
