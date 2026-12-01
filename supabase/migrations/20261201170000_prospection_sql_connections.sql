alter table public.prospection_api_config
  add column if not exists sql_provider text not null default 'rest',
  add column if not exists sql_host text,
  add column if not exists sql_port integer,
  add column if not exists sql_database text,
  add column if not exists sql_username text,
  add column if not exists encrypted_sql_password text,
  add column if not exists sql_ssl boolean not null default true,
  add column if not exists sql_schema text not null default 'public',
  add column if not exists sql_table text,
  add column if not exists sql_mapping jsonb not null default '{}'::jsonb;

alter table public.prospection_api_config
  drop constraint if exists prospection_api_config_sql_provider_check;
alter table public.prospection_api_config
  add constraint prospection_api_config_sql_provider_check
  check (sql_provider in ('rest', 'postgres', 'supabase', 'mysql', 'mariadb', 'sqlserver'));

notify pgrst, 'reload schema';
