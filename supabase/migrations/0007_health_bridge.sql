-- Dusk: Apple Health two-way bridge (iOS Shortcuts <-> /api/health/*).
--
-- A web app cannot reach HealthKit, so two user-built Shortcuts move data with
-- a personal bearer token (see src/lib/health-bridge/contract.ts):
--   GET  /api/health/pull  Dusk -> Health items changed since the pull cursor
--   POST /api/health/ack   confirms a pull (advances the cursor)
--   POST /api/health/push  Health -> Dusk daily metrics, sleep, weight, workouts
--
-- What this adds
-- * public.health_daily: synced table (local Dexie table `healthDaily`), one
--   row per day (id 'hd-YYYY-MM-DD'). Same sync columns, trigger, RLS and
--   grants as the 0001/0002 tables (own rows, active user, no delete policy:
--   soft deletes only). Not shared with viewers (like checkins / cardio).
-- * public.health_tokens: one token per user. Only the sha256 hex of the token
--   is stored. No client access at all (RLS on, no policies, no grants); the
--   signed-in client uses the RPCs below, the API routes use service_role.
--     pull_cursor        server_updated_at already sent to Health (exclusive)
--     backfill_from      nothing dated before this is ever sent (first token:
--                        now() - 30 days, so the first pull is not the user's
--                        whole history)
--     nutrition_through  last finished day whose meals were sent
--     pending            what the last pull returned, promoted by ack
--     rl_*               request counter for the rate limit
-- * public.health_sent: ids of items already confirmed in Health (one row per
--   item). Shortcuts can only ADD Health samples, never edit them, so an item
--   is sent once even if the record is edited later. Kept when the token is
--   revoked, so a new token never re-sends what Health already has.
-- * RPCs for the signed-in client (authenticated, active users only):
--     create_health_token()  -> text   new token, replaces any previous one
--     revoke_health_token()  -> void
--     health_bridge_status() -> (has_token, created_at, last_pull_at, last_push_at)
-- * RPCs for the API routes (service_role only):
--     health_token_auth(hash, limit) -> user, cursor, ... + rate-limit verdict
--     health_bridge_ack(user, cursor) -> 'ok' | 'stale' | 'missing'
--
-- Token format: 'dusk_' + 64 hex chars (two gen_random_uuid() values, ~244
-- random bits; built in since PG 13, no extension needed).
--
-- Safe to re-run: if not exists / create or replace / drop ... if exists.

-- ---------------------------------------------------------------- health_daily

create table if not exists public.health_daily (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  rev integer not null default 1,
  device_id text,
  server_updated_at timestamptz not null default now(),

  date_key date not null,
  steps double precision,
  active_kcal double precision,
  walking_km double precision,
  flights double precision,
  resting_hr double precision,
  hrv_ms double precision,
  vo2max double precision,
  body_fat_pct double precision,
  sleep_min double precision,
  source text not null default '',

  primary key (user_id, id)
);

alter table public.health_daily drop constraint if exists health_daily_source_len;
alter table public.health_daily
  add constraint health_daily_source_len check (char_length(source) <= 200) not valid;

drop trigger if exists health_daily_server_updated_at on public.health_daily;
create trigger health_daily_server_updated_at before insert or update on public.health_daily
  for each row execute function public.dusk_touch_server_updated_at();

create index if not exists health_daily_user_server_updated_idx on public.health_daily (user_id, server_updated_at);
create index if not exists health_daily_date_idx on public.health_daily (user_id, date_key);

alter table public.health_daily enable row level security;

drop policy if exists health_daily_select_own on public.health_daily;
create policy health_daily_select_own on public.health_daily for select to authenticated
  using ((select auth.uid()) = user_id and (select public.is_active_user()));
drop policy if exists health_daily_insert_own on public.health_daily;
create policy health_daily_insert_own on public.health_daily for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.is_active_user()));
drop policy if exists health_daily_update_own on public.health_daily;
create policy health_daily_update_own on public.health_daily for update to authenticated
  using ((select auth.uid()) = user_id and (select public.is_active_user()))
  with check ((select auth.uid()) = user_id and (select public.is_active_user()));

revoke all on table public.health_daily from anon;
revoke delete, truncate on table public.health_daily from authenticated;
grant select, insert, update on table public.health_daily to authenticated;
grant all privileges on table public.health_daily to service_role;

-- Pull queries filter these tables by server_updated_at / date_key (0001 has
-- the (user_id, server_updated_at) indexes); bodyweights by date for push.
create index if not exists bodyweights_date_idx on public.bodyweights (user_id, date_key);

-- ---------------------------------------------------------------- health_tokens

create table if not exists public.health_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_pull_at timestamptz,
  last_push_at timestamptz,
  pull_cursor timestamptz not null default now(),
  backfill_from timestamptz not null default (now() - interval '30 days'),
  nutrition_through date,
  pending jsonb,
  rl_window_start timestamptz,
  rl_count integer not null default 0
);

alter table public.health_tokens drop constraint if exists health_tokens_pending_size;
alter table public.health_tokens
  add constraint health_tokens_pending_size check (pending is null or octet_length(pending::text) <= 64000) not valid;

alter table public.health_tokens enable row level security;
revoke all on table public.health_tokens from public, anon, authenticated;
grant all privileges on table public.health_tokens to service_role;

-- ---------------------------------------------------------------- health_sent

create table if not exists public.health_sent (
  user_id uuid not null references auth.users (id) on delete cascade,
  item_id text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

alter table public.health_sent enable row level security;
revoke all on table public.health_sent from public, anon, authenticated;
grant all privileges on table public.health_sent to service_role;

-- ---------------------------------------------------------------- client RPCs

-- New token (shown once). Replacing a token keeps the cursor, backfill date
-- and nutrition progress, so nothing is sent to Health twice.
create or replace function public.create_health_token()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  tok text;
begin
  if uid is null or not public.is_active_user() then
    raise exception 'Sign in with an active account.' using errcode = '42501';
  end if;

  tok := 'dusk_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  insert into public.health_tokens as t (user_id, token_hash, created_at, pull_cursor, backfill_from)
  values (uid, encode(sha256(convert_to(tok, 'UTF8')), 'hex'), now(), now() - interval '30 days', now() - interval '30 days')
  on conflict (user_id) do update
    set token_hash = excluded.token_hash,
        created_at = excluded.created_at,
        pending = null,
        rl_window_start = null,
        rl_count = 0;

  return tok;
end;
$$;

create or replace function public.revoke_health_token()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'Sign in with an active account.' using errcode = '42501';
  end if;
  delete from public.health_tokens where user_id = auth.uid();
end;
$$;

-- Always one row; has_token = false when there is none.
create or replace function public.health_bridge_status()
returns table (has_token boolean, created_at timestamptz, last_pull_at timestamptz, last_push_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select t.user_id is not null, t.created_at, t.last_pull_at, t.last_push_at
  from (select 1) one
  left join public.health_tokens t
    on t.user_id = (select auth.uid()) and (select public.is_active_user());
$$;

-- ---------------------------------------------------------------- route RPCs (service_role)

-- Look a token up by hash, count the request (rolling 1-hour window) and
-- report whether it is within p_limit. No row = unknown token. Revoked
-- accounts get no row either.
create or replace function public.health_token_auth(p_hash text, p_limit integer default 120)
returns table (
  user_id uuid, pull_cursor timestamptz, backfill_from timestamptz, nutrition_through date,
  timezone text, allowed boolean
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  return query
  with hit as (
    update public.health_tokens t
       set rl_count = case when t.rl_window_start > now() - interval '1 hour' then t.rl_count + 1 else 1 end,
           rl_window_start = case when t.rl_window_start > now() - interval '1 hour' then t.rl_window_start else now() end
     where t.token_hash = p_hash
       and exists (select 1 from public.profiles p where p.id = t.user_id and p.status = 'active')
    returning t.user_id, t.pull_cursor, t.backfill_from, t.nutrition_through, t.rl_count
  )
  select h.user_id, h.pull_cursor, h.backfill_from, h.nutrition_through,
         (select s.timezone from public.settings s where s.user_id = h.user_id and s.id = 'settings' and s.deleted_at is null),
         h.rl_count <= coalesce(p_limit, 120)
  from hit h;
end;
$$;

-- Confirm the last pull. p_cursor must be the cursor that pull returned;
-- anything else is 'stale' (pull again). The cursor only moves forward.
create or replace function public.health_bridge_ack(p_user uuid, p_cursor text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  pend jsonb;
  cur timestamptz;
begin
  select t.pending into pend from public.health_tokens t where t.user_id = p_user for update;
  if not found then
    return 'missing';
  end if;
  if pend is null or pend->>'cursor' is distinct from p_cursor then
    return 'stale';
  end if;

  cur := least((pend->>'cursor')::timestamptz, now());

  insert into public.health_sent (user_id, item_id)
  select p_user, x from jsonb_array_elements_text(coalesce(pend->'ids', '[]'::jsonb)) as x
  on conflict do nothing;

  update public.health_tokens t
     set pull_cursor = greatest(t.pull_cursor, cur),
         nutrition_through = case
           when pend->>'nutritionThrough' is null then t.nutrition_through
           else greatest(coalesce(t.nutrition_through, (pend->>'nutritionThrough')::date), (pend->>'nutritionThrough')::date)
         end,
         last_pull_at = now(),
         pending = null
   where t.user_id = p_user;

  return 'ok';
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.create_health_token()',
    'public.revoke_health_token()',
    'public.health_bridge_status()'
  ]
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;

  foreach f in array array[
    'public.health_token_auth(text, integer)',
    'public.health_bridge_ack(uuid, text)'
  ]
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end
$$;
