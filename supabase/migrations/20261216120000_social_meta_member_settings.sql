-- Give every workspace member an isolated Meta application configuration.
-- Keep the legacy singleton untouched; copy it to its former owner when possible.
CREATE TABLE IF NOT EXISTS public.social_meta_member_settings (
  id bigserial PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  app_id varchar(24) NOT NULL,
  encrypted_app_secret text NOT NULL,
  redirect_uri text NOT NULL,
  graph_api_version varchar(16) NOT NULL DEFAULT 'v27.0',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id),
  CONSTRAINT social_meta_member_settings_app_id_chk CHECK (app_id ~ '^[0-9]{8,24}$'),
  CONSTRAINT social_meta_member_settings_graph_version_chk CHECK (graph_api_version ~ '^v[0-9]+[.]0$')
);

CREATE INDEX IF NOT EXISTS social_meta_member_settings_user_idx
  ON public.social_meta_member_settings(user_id);

ALTER TABLE public.social_meta_member_settings ENABLE ROW LEVEL SECURITY;

-- OAuth state records the exact member configuration that initiated the flow.
ALTER TABLE public.social_oauth_states
  ADD COLUMN IF NOT EXISTS meta_app_config_user_id bigint
  REFERENCES public.social_meta_member_settings(user_id) ON DELETE SET NULL;
ALTER TABLE public.social_oauth_states
  ADD COLUMN IF NOT EXISTS meta_app_config_updated_at timestamptz;

-- Preserve the old central configuration by assigning it to the administrator
-- who last saved it. No credentials are copied to other members.
INSERT INTO public.social_meta_member_settings
  (user_id, app_id, encrypted_app_secret, redirect_uri, graph_api_version, updated_at)
SELECT updated_by, app_id, encrypted_app_secret, redirect_uri, graph_api_version, COALESCE(updated_at, now())
  FROM public.social_meta_settings
 WHERE id = 1
   AND updated_by IS NOT NULL
   AND COALESCE(app_id, '') <> ''
   AND COALESCE(encrypted_app_secret, '') <> ''
ON CONFLICT (user_id) DO NOTHING;
