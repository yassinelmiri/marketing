alter table public.prospection_api_config
  add column if not exists supabase_url text,
  add column if not exists encrypted_supabase_key text;

notify pgrst, 'reload schema';
