-- Daily social-media performance metrics entered by members in their end-of-day reports.
ALTER TABLE social_daily_reports
  ADD COLUMN IF NOT EXISTS post_views BIGINT NOT NULL DEFAULT 0 CHECK (post_views >= 0),
  ADD COLUMN IF NOT EXISTS post_shares BIGINT NOT NULL DEFAULT 0 CHECK (post_shares >= 0),
  ADD COLUMN IF NOT EXISTS followers BIGINT NOT NULL DEFAULT 0 CHECK (followers >= 0),
  ADD COLUMN IF NOT EXISTS visitors BIGINT NOT NULL DEFAULT 0 CHECK (visitors >= 0);
