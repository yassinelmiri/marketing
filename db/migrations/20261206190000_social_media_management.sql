-- Social Media Management: independent projects, weekly planning, reporting and evaluations.
CREATE TABLE IF NOT EXISTS social_projects (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  color VARCHAR(24) NOT NULL DEFAULT '#8b5cf6',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by BIGINT REFERENCES user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS social_project_members (
  project_id BIGINT NOT NULL REFERENCES social_projects(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  assigned_by BIGINT REFERENCES user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(project_id,user_id)
);

CREATE TABLE IF NOT EXISTS social_project_platforms (
  id BIGSERIAL PRIMARY KEY,
  project_id BIGINT NOT NULL REFERENCES social_projects(id) ON DELETE CASCADE,
  platform VARCHAR(24) NOT NULL CHECK (platform IN ('facebook','instagram','tiktok','linkedin','x')),
  account_name VARCHAR(160) NOT NULL DEFAULT '',
  account_url TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(project_id,platform)
);

CREATE TABLE IF NOT EXISTS social_agenda_tasks (
  id BIGSERIAL PRIMARY KEY,
  project_id BIGINT NOT NULL REFERENCES social_projects(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  task_date DATE NOT NULL,
  title VARCHAR(240) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  content_type VARCHAR(16) NOT NULL DEFAULT 'other' CHECK (content_type IN ('image','video','share','other')),
  status VARCHAR(16) NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','done')),
  completed_at TIMESTAMPTZ,
  created_by BIGINT REFERENCES user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS social_daily_reports (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  project_id BIGINT REFERENCES social_projects(id) ON DELETE SET NULL,
  report_date DATE NOT NULL,
  completed_text TEXT NOT NULL DEFAULT '',
  incomplete_text TEXT NOT NULL DEFAULT '',
  difficulties TEXT NOT NULL DEFAULT '',
  post_views BIGINT NOT NULL DEFAULT 0 CHECK (post_views >= 0),
  post_shares BIGINT NOT NULL DEFAULT 0 CHECK (post_shares >= 0),
  followers BIGINT NOT NULL DEFAULT 0 CHECK (followers >= 0),
  visitors BIGINT NOT NULL DEFAULT 0 CHECK (visitors >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id,project_id,report_date)
);

CREATE TABLE IF NOT EXISTS social_evaluations (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  period_type VARCHAR(12) NOT NULL CHECK (period_type IN ('weekly','monthly')),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  score NUMERIC(5,2),
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id,period_type,period_start)
);

CREATE TABLE IF NOT EXISTS social_issues (
  id BIGSERIAL PRIMARY KEY,
  project_id BIGINT NOT NULL REFERENCES social_projects(id) ON DELETE CASCADE,
  reported_by BIGINT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'new' CHECK (status IN ('new','in_progress','resolved')),
  resolved_by BIGINT REFERENCES user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS social_project_members_user_idx ON social_project_members(user_id,project_id);
CREATE INDEX IF NOT EXISTS social_agenda_tasks_date_idx ON social_agenda_tasks(task_date,user_id,project_id);
CREATE INDEX IF NOT EXISTS social_daily_reports_date_idx ON social_daily_reports(report_date,user_id);
CREATE INDEX IF NOT EXISTS social_evaluations_period_idx ON social_evaluations(period_type,period_start,user_id);
CREATE INDEX IF NOT EXISTS social_issues_status_idx ON social_issues(status,created_at DESC);

-- Make the module assignable to members from Administration > Permissions.
INSERT INTO public.permissions (nom,code,description)
SELECT 'Social Media Management','social-media.access','Accès au module Social Media Management'
WHERE NOT EXISTS (SELECT 1 FROM public.permissions WHERE code='social-media.access');

-- Idempotency ledger used by the scheduled weekly/monthly questionnaire dispatcher.
CREATE TABLE IF NOT EXISTS social_evaluation_dispatches (
  user_id BIGINT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  period_type VARCHAR(12) NOT NULL CHECK (period_type IN ('weekly','monthly')),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,period_type,period_start)
);

CREATE TABLE IF NOT EXISTS social_daily_reminder_dispatches (
  user_id BIGINT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  report_date DATE NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,report_date)
);


-- Extend existing installations with daily social performance indicators.
ALTER TABLE social_daily_reports ADD COLUMN IF NOT EXISTS post_views BIGINT NOT NULL DEFAULT 0 CHECK (post_views >= 0);
ALTER TABLE social_daily_reports ADD COLUMN IF NOT EXISTS post_shares BIGINT NOT NULL DEFAULT 0 CHECK (post_shares >= 0);
ALTER TABLE social_daily_reports ADD COLUMN IF NOT EXISTS followers BIGINT NOT NULL DEFAULT 0 CHECK (followers >= 0);
ALTER TABLE social_daily_reports ADD COLUMN IF NOT EXISTS visitors BIGINT NOT NULL DEFAULT 0 CHECK (visitors >= 0);
