-- Social accounts are owned by the member who completed OAuth.
-- Keep projects as shared workspaces, but remove manual member assignment.
ALTER TABLE public.social_connections
  DROP CONSTRAINT IF EXISTS social_connections_project_id_platform_provider_account_id_key;

UPDATE public.social_connections sc
   SET connected_by = sp.created_by
  FROM public.social_projects sp
 WHERE sc.project_id = sp.id
   AND sc.connected_by IS NULL
   AND sp.created_by IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS social_connections_project_platform_account_owner_uidx
  ON public.social_connections (project_id, platform, provider_account_id, connected_by);

CREATE INDEX IF NOT EXISTS social_connections_owner_project_platform_idx
  ON public.social_connections (connected_by, project_id, platform, status);

DROP TABLE IF EXISTS public.social_project_members;
