-- Social Media & Ads Manager: project-scoped official platform connections and API-sourced data.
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
  PRIMARY KEY (project_id, user_id)
);

-- One row per connected Page, Instagram account or ad account. Secrets are encrypted server-side.
CREATE TABLE IF NOT EXISTS social_connections (
  id BIGSERIAL PRIMARY KEY,
  project_id BIGINT NOT NULL REFERENCES social_projects(id) ON DELETE CASCADE,
  platform VARCHAR(24) NOT NULL CHECK (platform IN ('facebook','instagram','meta_ads','linkedin','tiktok')),
  provider_account_id VARCHAR(200) NOT NULL,
  account_name VARCHAR(200) NOT NULL DEFAULT '',
  account_url TEXT NOT NULL DEFAULT '',
  encrypted_access_token TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ,
  status VARCHAR(20) NOT NULL DEFAULT 'connected' CHECK (status IN ('connected','expired','revoked','error')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  connected_by BIGINT REFERENCES user_profiles(id) ON DELETE SET NULL,
  last_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, platform, provider_account_id)
);

CREATE TABLE IF NOT EXISTS social_oauth_states (
  state_hash CHAR(64) PRIMARY KEY,
  project_id BIGINT NOT NULL REFERENCES social_projects(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS social_posts (
  id BIGSERIAL PRIMARY KEY,
  project_id BIGINT NOT NULL REFERENCES social_projects(id) ON DELETE CASCADE,
  connection_id BIGINT REFERENCES social_connections(id) ON DELETE SET NULL,
  platform VARCHAR(24) NOT NULL CHECK (platform IN ('facebook','instagram','linkedin','tiktok')),
  caption TEXT NOT NULL DEFAULT '',
  media_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','scheduled','publishing','published','failed','cancelled')),
  scheduled_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  external_post_id VARCHAR(240),
  error_message TEXT,
  created_by BIGINT REFERENCES user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS social_metrics_daily (
  id BIGSERIAL PRIMARY KEY,
  project_id BIGINT NOT NULL REFERENCES social_projects(id) ON DELETE CASCADE,
  connection_id BIGINT REFERENCES social_connections(id) ON DELETE CASCADE,
  platform VARCHAR(24) NOT NULL,
  metric_date DATE NOT NULL,
  metric_key VARCHAR(80) NOT NULL,
  metric_value NUMERIC(20,4) NOT NULL DEFAULT 0,
  source VARCHAR(24) NOT NULL DEFAULT 'api' CHECK (source IN ('api','manual_import')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (connection_id, metric_date, metric_key)
);

CREATE TABLE IF NOT EXISTS social_ad_campaigns (
  id BIGSERIAL PRIMARY KEY,
  project_id BIGINT NOT NULL REFERENCES social_projects(id) ON DELETE CASCADE,
  connection_id BIGINT REFERENCES social_connections(id) ON DELETE SET NULL,
  external_campaign_id VARCHAR(240),
  name VARCHAR(240) NOT NULL,
  objective VARCHAR(80),
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  daily_budget_minor BIGINT,
  lifetime_budget_minor BIGINT,
  currency CHAR(3),
  start_at TIMESTAMPTZ,
  end_at TIMESTAMPTZ,
  insights JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by BIGINT REFERENCES user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS social_ad_sets (
  id BIGSERIAL PRIMARY KEY,
  campaign_id BIGINT NOT NULL REFERENCES social_ad_campaigns(id) ON DELETE CASCADE,
  external_ad_set_id VARCHAR(240),
  name VARCHAR(240) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  targeting JSONB NOT NULL DEFAULT '{}'::jsonb,
  budget_minor BIGINT,
  start_at TIMESTAMPTZ,
  end_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS social_ads (
  id BIGSERIAL PRIMARY KEY,
  ad_set_id BIGINT NOT NULL REFERENCES social_ad_sets(id) ON DELETE CASCADE,
  external_ad_id VARCHAR(240),
  name VARCHAR(240) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  creative JSONB NOT NULL DEFAULT '{}'::jsonb,
  insights JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS social_project_members_user_idx ON social_project_members(user_id, project_id);
CREATE INDEX IF NOT EXISTS social_connections_project_idx ON social_connections(project_id, platform, status);
CREATE INDEX IF NOT EXISTS social_posts_schedule_idx ON social_posts(status, scheduled_at) WHERE status = 'scheduled';
CREATE INDEX IF NOT EXISTS social_metrics_project_date_idx ON social_metrics_daily(project_id, metric_date DESC);
CREATE INDEX IF NOT EXISTS social_ad_campaigns_project_idx ON social_ad_campaigns(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS social_oauth_states_expiry_idx ON social_oauth_states(expires_at);

INSERT INTO public.permissions (nom, code, description)
SELECT 'Social Media & Ads', 'social-media.access', 'Accès aux projets Social Media, connexions API et publicités'
WHERE NOT EXISTS (SELECT 1 FROM public.permissions WHERE code = 'social-media.access');

-- Preserve per-user connection ownership and allow campaign upserts by provider ID.
CREATE INDEX IF NOT EXISTS social_connections_connected_by_idx
  ON social_connections(connected_by, project_id);

CREATE UNIQUE INDEX IF NOT EXISTS social_ad_campaigns_connection_external_uidx
  ON social_ad_campaigns(connection_id, external_campaign_id);
