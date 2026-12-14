-- The Social Media module no longer uses project records as an ownership boundary.
-- API routes intentionally store project_id=NULL for accounts, OAuth states, posts,
-- analytics and campaigns. Keep the FK for legacy non-null values, but allow the
-- projectless workspace model used by the current application.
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
