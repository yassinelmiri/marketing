-- Remove the Social Media project concept without deleting connected accounts or their encrypted tokens.
-- Every table referencing social_projects keeps its rows and receives a NULL project_id.
BEGIN;

DO $$
DECLARE
  fk RECORD;
  new_constraint TEXT;
BEGIN
  FOR fk IN
    SELECT
      c.conrelid::regclass AS table_name,
      c.conname AS constraint_name,
      a.attname AS column_name
    FROM pg_constraint c
    JOIN LATERAL unnest(c.conkey) AS key(attnum) ON TRUE
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = key.attnum
    WHERE c.contype = 'f'
      AND c.confrelid = 'public.social_projects'::regclass
      AND c.conrelid IS DISTINCT FROM to_regclass('public.social_project_members')
      AND array_length(c.conkey, 1) = 1
      AND a.attname = 'project_id'
  LOOP
    EXECUTE format('ALTER TABLE %s ALTER COLUMN project_id DROP NOT NULL', fk.table_name);
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', fk.table_name, fk.constraint_name);
    new_constraint := left(replace(fk.table_name::text, '.', '_') || '_project_id_set_null_fkey', 63);
    EXECUTE format(
      'ALTER TABLE %s ADD CONSTRAINT %I FOREIGN KEY (project_id) REFERENCES public.social_projects(id) ON DELETE SET NULL',
      fk.table_name,
      new_constraint
    );
  END LOOP;
END
$$;

-- The previous project-scoped uniqueness no longer applies after project_id is cleared.
DROP INDEX IF EXISTS public.social_connections_project_platform_account_owner_uidx;
DROP INDEX IF EXISTS public.social_connections_project_idx;
CREATE INDEX IF NOT EXISTS social_connections_owner_platform_account_idx
  ON public.social_connections (connected_by, platform, provider_account_id);

-- Project membership assignments have no meaning after projects are removed.
-- Drop this dependent table before deleting projects so its FK cannot block the cleanup.
DROP TABLE IF EXISTS public.social_project_members;

-- Preserve every connection row, encrypted token, post, metric and campaign.
DELETE FROM public.social_projects;

COMMIT;
