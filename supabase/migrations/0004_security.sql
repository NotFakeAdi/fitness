-- Dusk: abuse limits for the client-writable log tables (security audit, 2026-12).
--
-- What this adds
-- * Per-user insert rate limits, enforced in the database (the client throttles
--   too, but a signed-in user can call the REST API directly):
--     feedback       20 rows per user per rolling 24 h
--     error_logs    100 rows per user per rolling hour
--     activity_logs 300 rows per user per rolling hour
--   Over the limit the insert fails with SQLSTATE P0001 and a message that
--   starts with 'rate_limited'. service_role inserts (no auth.uid()) are not
--   limited.
-- * error_logs rows written by a signed-in user always carry that user's id
--   (the 0002 policy allowed user_id = null, which would dodge the limit).
-- * Size caps on the free-form jsonb / text columns that 0002 left unbounded.
--   Added NOT VALID: enforced for new rows, existing rows are not rechecked.
-- * Indexes (user_id, created_at) so the limit checks stay cheap.
--
-- RLS of 0001-0003 is unchanged (reviewed: own rows only, admin reads via
-- is_admin(), log tables insert-only, profiles column grant = onboarded only).
--
-- Safe to re-run: create or replace / drop ... if exists / if not exists.

-- ---------------------------------------------------------------- indexes

create index if not exists feedback_user_created_idx on public.feedback (user_id, created_at desc);
create index if not exists error_logs_user_created_idx on public.error_logs (user_id, created_at desc);
create index if not exists activity_logs_user_created_idx on public.activity_logs (user_id, created_at desc);

-- ---------------------------------------------------------------- rate limit trigger
-- security definer: the inserting user cannot SELECT the log tables (admin-only
-- RLS), so the count has to run with the owner's rights. search_path is empty
-- and every name is schema-qualified.

create or replace function public.dusk_rate_limit_logs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  max_rows int;
  win interval;
  n int;
begin
  -- service_role / SQL editor: no limit.
  if uid is null then
    return new;
  end if;

  if tg_table_name = 'feedback' then
    max_rows := 20;
    win := interval '24 hours';
  elsif tg_table_name = 'error_logs' then
    new.user_id := uid;
    max_rows := 100;
    win := interval '1 hour';
  elsif tg_table_name = 'activity_logs' then
    max_rows := 300;
    win := interval '1 hour';
  else
    return new;
  end if;

  execute format(
    'select count(*) from public.%I where user_id = $1 and created_at > now() - $2',
    tg_table_name)
  into n
  using uid, win;

  if n >= max_rows then
    raise exception 'rate_limited: too many % rows, try again later', tg_table_name
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke execute on function public.dusk_rate_limit_logs() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['feedback', 'error_logs', 'activity_logs']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_rate_limit', t);
    execute format(
      'create trigger %I before insert on public.%I
         for each row execute function public.dusk_rate_limit_logs()',
      t || '_rate_limit', t);
  end loop;
end
$$;

-- ---------------------------------------------------------------- size caps

alter table public.feedback drop constraint if exists feedback_route_len;
alter table public.feedback
  add constraint feedback_route_len check (route is null or char_length(route) <= 500) not valid;

alter table public.feedback drop constraint if exists feedback_device_info_size;
alter table public.feedback
  add constraint feedback_device_info_size check (octet_length(device_info::text) <= 8000) not valid;

alter table public.error_logs drop constraint if exists error_logs_metadata_size;
alter table public.error_logs
  add constraint error_logs_metadata_size check (octet_length(metadata::text) <= 8000) not valid;

alter table public.activity_logs drop constraint if exists activity_logs_metadata_size;
alter table public.activity_logs
  add constraint activity_logs_metadata_size check (octet_length(metadata::text) <= 4000) not valid;

-- ---------------------------------------------------------------- tidy grants
-- Trigger functions cannot be called directly anyway; drop the default PUBLIC
-- execute grant so they do not show up as callable RPCs.

revoke execute on function public.dusk_touch_updated_at() from public, anon, authenticated;
revoke execute on function public.dusk_touch_broadcast() from public, anon, authenticated;
revoke execute on function public.dusk_touch_server_updated_at() from public, anon, authenticated;
