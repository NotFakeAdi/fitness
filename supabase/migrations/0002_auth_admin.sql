-- Dusk: accounts, access control and admin tooling.
--
-- Design notes
-- * Every auth user gets a public.profiles row (trigger on auth.users + backfill).
--   role ('user' | 'admin') and status ('active' | 'revoked') live there.
-- * A revoked user keeps their session but RLS stops all reads/writes of synced
--   data: every 0001 table policy now also requires public.is_active_user().
--   The user can still read their own profile row, so the app can show the
--   revoked state.
-- * Clients may change exactly one profile column, onboarded (column-level
--   grant). role/status/email are changed by admin server actions that use the
--   service_role key (which bypasses RLS and grants).
-- * app_config is a single row (id = 1) readable by everyone, writable by admins.
-- * activity_logs / error_logs / feedback are append-only for clients and
--   readable by admins only. No update/delete for anyone but service_role.
--
-- Safe to re-run: if not exists / create or replace / drop ... if exists.

-- ---------------------------------------------------------------- helpers

create or replace function public.dusk_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------- profiles

create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text,
  role        text not null default 'user' check (role in ('user', 'admin')),
  status      text not null default 'active' check (status in ('active', 'revoked')),
  onboarded   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.dusk_touch_updated_at();

create index if not exists profiles_role_idx on public.profiles (role);
create index if not exists profiles_status_idx on public.profiles (status);

-- New auth user -> profile row.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill users who signed up before this migration.
insert into public.profiles (id, email)
select u.id, u.email from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------- access helpers
-- security definer so they read profiles without going through its RLS
-- (avoids policy recursion). Wrapped in (select ...) inside policies so they
-- run once per statement, not once per row.

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'active'
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status = 'active'
  );
$$;

revoke execute on function public.is_active_user() from public, anon;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_active_user() to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, service_role;

-- ---------------------------------------------------------------- profiles RLS

alter table public.profiles enable row level security;

drop policy if exists profiles_select_own_or_admin on public.profiles;
create policy profiles_select_own_or_admin on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

-- Own row, while active. The column grant below limits this to `onboarded`.
drop policy if exists profiles_update_own_active on public.profiles;
create policy profiles_update_own_active on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and (select public.is_active_user()))
  with check (id = (select auth.uid()) and (select public.is_active_user()));

revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (onboarded) on table public.profiles to authenticated;

-- ---------------------------------------------------------------- app_config

create table if not exists public.app_config (
  id                    int primary key default 1 check (id = 1),
  allow_signups         boolean not null default true,
  broadcast_message     text,
  broadcast_updated_at  timestamptz
);

insert into public.app_config (id) values (1) on conflict (id) do nothing;

-- Stamp broadcast_updated_at whenever the message changes, so clients can tell
-- a new broadcast from one they already dismissed.
create or replace function public.dusk_touch_broadcast()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.broadcast_message is distinct from old.broadcast_message then
    new.broadcast_updated_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists app_config_broadcast on public.app_config;
create trigger app_config_broadcast
  before insert or update on public.app_config
  for each row execute function public.dusk_touch_broadcast();

alter table public.app_config enable row level security;

drop policy if exists app_config_select_all on public.app_config;
create policy app_config_select_all on public.app_config
  for select to anon, authenticated
  using (true);

drop policy if exists app_config_insert_admin on public.app_config;
create policy app_config_insert_admin on public.app_config
  for insert to authenticated
  with check ((select public.is_admin()));

drop policy if exists app_config_update_admin on public.app_config;
create policy app_config_update_admin on public.app_config
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

revoke all on table public.app_config from anon, authenticated;
grant select on table public.app_config to anon, authenticated;
grant insert, update on table public.app_config to authenticated;

-- ---------------------------------------------------------------- activity_logs

create table if not exists public.activity_logs (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  action      text not null check (action in ('login', 'workout_finished', 'sync_completed', 'food_logged')),
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists activity_logs_user_idx on public.activity_logs (user_id);
create index if not exists activity_logs_created_idx on public.activity_logs (created_at desc);

-- ---------------------------------------------------------------- error_logs

create table if not exists public.error_logs (
  id          bigint generated always as identity primary key,
  user_id     uuid default auth.uid() references auth.users (id) on delete set null,
  source      text not null check (char_length(source) between 1 and 200),
  message     text not null check (char_length(message) between 1 and 4000),
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists error_logs_user_idx on public.error_logs (user_id);
create index if not exists error_logs_created_idx on public.error_logs (created_at desc);

-- ---------------------------------------------------------------- feedback

create table if not exists public.feedback (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  message      text not null check (char_length(message) between 1 and 4000),
  route        text,
  device_info  jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);

create index if not exists feedback_user_idx on public.feedback (user_id);
create index if not exists feedback_created_idx on public.feedback (created_at desc);

-- ---------------------------------------------------------------- log tables RLS
-- Append-only for active users, readable by admins. No update/delete policies.

alter table public.activity_logs enable row level security;
alter table public.error_logs enable row level security;
alter table public.feedback enable row level security;

drop policy if exists activity_logs_insert_own on public.activity_logs;
create policy activity_logs_insert_own on public.activity_logs
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_active_user()));

drop policy if exists error_logs_insert_own on public.error_logs;
create policy error_logs_insert_own on public.error_logs
  for insert to authenticated
  with check (
    (user_id is null or user_id = (select auth.uid()))
    and (select public.is_active_user())
  );

drop policy if exists feedback_insert_own on public.feedback;
create policy feedback_insert_own on public.feedback
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_active_user()));

drop policy if exists activity_logs_select_admin on public.activity_logs;
create policy activity_logs_select_admin on public.activity_logs
  for select to authenticated
  using ((select public.is_admin()));

drop policy if exists error_logs_select_admin on public.error_logs;
create policy error_logs_select_admin on public.error_logs
  for select to authenticated
  using ((select public.is_admin()));

drop policy if exists feedback_select_admin on public.feedback;
create policy feedback_select_admin on public.feedback
  for select to authenticated
  using ((select public.is_admin()));

do $$
declare
  t text;
begin
  foreach t in array array['activity_logs', 'error_logs', 'feedback']
  loop
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select, insert on table public.%I to authenticated', t);
  end loop;
end
$$;

-- ---------------------------------------------------------------- tighten 0001 tables
-- Same table list and policy names as 0001; adds the active-user requirement.
-- Still no delete policy (soft deletes) and the same grants.

do $$
declare
  t text;
begin
  foreach t in array array[
    'settings', 'exercises', 'programs', 'sessions', 'session_exercises', 'sets', 'recommendations',
    'foods', 'meals', 'food_entries', 'bodyweights', 'measurements', 'cardio', 'checkins'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', t || '_select_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_update_own', t);

    execute format(
      'create policy %I on public.%I for select to authenticated
         using ((select auth.uid()) = user_id and (select public.is_active_user()))',
      t || '_select_own', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated
         with check ((select auth.uid()) = user_id and (select public.is_active_user()))',
      t || '_insert_own', t);
    execute format(
      'create policy %I on public.%I for update to authenticated
         using ((select auth.uid()) = user_id and (select public.is_active_user()))
         with check ((select auth.uid()) = user_id and (select public.is_active_user()))',
      t || '_update_own', t);
  end loop;
end
$$;

-- ---------------------------------------------------------------- promote an admin
-- Run once in the SQL editor after signing up with your own account:
--
--   update public.profiles set role = 'admin' where email = 'YOU@example.com';
