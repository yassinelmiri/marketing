-- Social Media & Ads Manager: project-scoped Meta connections and multi-user ownership.
-- Meta App credentials remain application-level; each OAuth connection stores its own encrypted token.

CREATE TABLE IF NOT EXISTS public.social_projects (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  color VARCHAR(24) NOT NULL DEFAULT '#8b5cf6',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by BIGINT REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.social_project_members (
  project_id BIGINT NOT NULL REFERENCES public.social_projects(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  assigned_by BIGINT REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.social_connections (
  id BIGSERIAL PRIMARY KEY,
  project_id BIGINT NOT NULL REFERENCES public.social_projects(id) ON DELETE CASCADE,
  platform VARCHAR(24) NOT NULL CHECK (platform IN ('facebook','instagram','meta_ads','linkedin','tiktok')),
  provider_account_id VARCHAR(160) NOT NULL,
  account_name VARCHAR(240) NOT NULL,
  account_url TEXT,
  encrypted_access_token TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ,
  status VARCHAR(24) NOT NULL DEFAULT 'connected' CHECK (status IN ('connected','expired','error','revoked')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  connected_by BIGINT REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  last_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, platform, provider_account_id)
);

CREATE TABLE IF NOT EXISTS public.social_oauth_states (
  id BIGSERIAL PRIMARY KEY,
  state_hash CHAR(64) NOT NULL UNIQUE,
  project_id BIGINT NOT NULL REFERENCES public.social_projects(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.social_ad_campaigns (
  id BIGSERIAL PRIMARY KEY,
  project_id BIGINT NOT NULL REFERENCES public.social_projects(id) ON DELETE CASCADE,
  connection_id BIGINT NOT NULL REFERENCES public.social_connections(id) ON DELETE CASCADE,
  external_campaign_id VARCHAR(80) NOT NULL,
  name VARCHAR(240) NOT NULL,
  objective VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'PAUSED',
  created_by BIGINT REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (connection_id, external_campaign_id)
);

CREATE INDEX IF NOT EXISTS social_project_members_user_idx
  ON public.social_project_members(user_id, project_id);
CREATE INDEX IF NOT EXISTS social_connections_project_status_idx
  ON public.social_connections(project_id, status, platform);
CREATE INDEX IF NOT EXISTS social_connections_connected_by_idx
  ON public.social_connections(connected_by, project_id);
CREATE INDEX IF NOT EXISTS social_oauth_states_expiry_idx
  ON public.social_oauth_states(expires_at) WHERE consumed_at IS NULL;
CREATE INDEX IF NOT EXISTS social_ad_campaigns_project_idx
  ON public.social_ad_campaigns(project_id, connection_id, created_at DESC);

INSERT INTO public.permissions (nom, code, description)
SELECT 'Social Media & Ads', 'social-media.access', 'Accès au module Social Media & Ads'
WHERE NOT EXISTS (
  SELECT 1 FROM public.permissions WHERE code = 'social-media.access'
);
