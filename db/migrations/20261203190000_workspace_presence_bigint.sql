-- Presence tracking uses the same BIGINT key type as user_profiles.id.
CREATE TABLE IF NOT EXISTS public.workspace_presence (
  user_id BIGINT PRIMARY KEY REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.workspace_presence
  ALTER COLUMN user_id TYPE BIGINT USING user_id::BIGINT;

CREATE INDEX IF NOT EXISTS workspace_presence_last_seen_idx
  ON public.workspace_presence (last_seen_at DESC);
