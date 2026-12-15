-- Central Meta OAuth configuration. The secret is encrypted by the application before it reaches this table.
CREATE TABLE IF NOT EXISTS public.social_meta_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  app_id VARCHAR(64) NOT NULL,
  encrypted_app_secret TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  graph_api_version VARCHAR(16) NOT NULL DEFAULT 'v27.0'
    CHECK (graph_api_version ~ '^v[0-9]+[.]0$'),
  updated_by BIGINT REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.social_meta_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.social_meta_settings FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.social_meta_settings FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.social_meta_settings FROM authenticated;
  END IF;
END $$;

COMMENT ON TABLE public.social_meta_settings IS
  'Single-row server-only Meta OAuth configuration. App secret is AES-256-GCM encrypted by the application.';
