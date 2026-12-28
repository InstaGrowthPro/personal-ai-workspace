create table if not exists public.workspace_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  updated_at timestamptz not null default now()
);

alter table public.workspace_state enable row level security;

revoke all on table public.workspace_state from anon;
grant select, insert, update, delete on table public.workspace_state to authenticated;

drop policy if exists "workspace owner can read state" on public.workspace_state;
create policy "workspace owner can read state"
  on public.workspace_state for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "workspace owner can create state" on public.workspace_state;
create policy "workspace owner can create state"
  on public.workspace_state for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "workspace owner can update state" on public.workspace_state;
create policy "workspace owner can update state"
  on public.workspace_state for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "workspace owner can delete state" on public.workspace_state;
create policy "workspace owner can delete state"
  on public.workspace_state for delete to authenticated
  using (auth.uid() = user_id);
