-- Allow the current projectless Social Media workspace to persist records.
-- Keep existing project foreign keys and all connected account/token data intact.
-- Only remove NOT NULL from project_id so new records can use NULL.

ALTER TABLE IF EXISTS public.social_connections
  ALTER COLUMN project_id DROP NOT NULL;

ALTER TABLE IF EXISTS public.social_oauth_states
  ALTER COLUMN project_id DROP NOT NULL;

ALTER TABLE IF EXISTS public.social_posts
  ALTER COLUMN project_id DROP NOT NULL;

ALTER TABLE IF EXISTS public.social_metrics_daily
  ALTER COLUMN project_id DROP NOT NULL;

ALTER TABLE IF EXISTS public.social_ad_campaigns
  ALTER COLUMN project_id DROP NOT NULL;
