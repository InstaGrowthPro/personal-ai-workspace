create table if not exists public.auth_attempts (
  id bigint generated always as identity primary key,
  ip text not null,
  created_at timestamptz not null default now()
);

create index if not exists auth_attempts_ip_created_idx
  on public.auth_attempts (ip, created_at desc);

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  event text not null,
  ip text,
  user_agent text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_created_idx
  on public.audit_logs (created_at desc);

alter table public.auth_attempts enable row level security;
alter table public.audit_logs enable row level security;

revoke all on table public.auth_attempts from anon, authenticated;
revoke all on table public.audit_logs from anon, authenticated;

create or replace function public.cleanup_auth_attempts()
returns integer
language sql
security definer
set search_path = public
as $$
  delete from public.auth_attempts
  where created_at < now() - interval '24 hours';
  select 1;
$$;

