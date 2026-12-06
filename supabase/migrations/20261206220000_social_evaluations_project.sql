-- Link social evaluations to the project they evaluate.
ALTER TABLE social_evaluations
  ADD COLUMN IF NOT EXISTS project_id BIGINT REFERENCES social_projects(id) ON DELETE SET NULL;

-- Replace the old per-member period uniqueness with per-project period uniqueness.
ALTER TABLE social_evaluations
  DROP CONSTRAINT IF EXISTS social_evaluations_user_id_period_type_period_start_key;

CREATE UNIQUE INDEX IF NOT EXISTS social_evaluations_project_period_unique
  ON social_evaluations(user_id,project_id,period_type,period_start);

CREATE INDEX IF NOT EXISTS social_evaluations_project_idx
  ON social_evaluations(project_id,period_start DESC);
