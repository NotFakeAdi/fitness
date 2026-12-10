-- Dusk: permanent usernames and owner-granted sharing (People).
--
-- Run in the SQL editor after 0004. Safe to re-run: add column if not exists /
-- create or replace / drop ... if exists / on conflict do nothing.
--
-- Design notes
-- * profiles.username is lowercase, 3-20 chars of [a-z0-9_.], no leading or
--   trailing dot, no "..". Once set it can never change (trigger), except by
--   service_role or a direct SQL session (no JWT), i.e. the owner/admin.
--   Clients set it only through claim_username(); the profiles column grants
--   are unchanged (clients may still update only `onboarded`).
-- * display_name (1-40 chars) is set by claim_username() / set_display_name().
-- * Other users' profiles are never readable directly (profiles RLS is still
--   own row or admin). People are found through security-definer RPCs that
--   return id, username and display_name only, never email/role/status.
-- * public.shares: one row per (owner, viewer). The owner decides what the
--   viewer sees with four scopes:
--     workouts  -> sessions, session_exercises, sets, exercises, programs
--     live      -> only in-progress / paused sessions, their exercises and sets,
--                  and exercises (for names)
--     body      -> bodyweights, measurements
--     nutrition -> food_entries
--   Never shared: settings, checkins, foods, meals, recommendations, cardio,
--   photos (photos are never synced at all).
--   Caveat: RLS is per row, not per column. A viewer with `workouts` can read
--   sessions.notes / session_exercises.notes, and with `body` bodyweights.note,
--   through the raw API. The app never requests those columns.
-- * Shared-read policies are ADDITIONAL permissive SELECT policies named
--   <table>_select_shared; the 0001/0002 own-row policies are untouched. Each
--   starts with user_id <> auth.uid() so the owner's own reads (sync pulls)
--   skip the share lookup.
-- * Viewer and owner must both be active (not revoked).
-- * The sync engine pulls with an explicit user_id = me filter
--   (src/lib/sync/remote.ts), so shared rows never land in a viewer's local DB.

-- ---------------------------------------------------------------- profiles: username + display name

alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists display_name text;

alter table public.profiles drop constraint if exists profiles_username_format;
alter table public.profiles add constraint profiles_username_format check (
  username is null or (
    username ~ '^[a-z0-9_.]{3,20}$'
    and left(username, 1) <> '.'
    and right(username, 1) <> '.'
    and strpos(username, '..') = 0
  )
);

alter table public.profiles drop constraint if exists profiles_display_name_len;
alter table public.profiles add constraint profiles_display_name_len check (
  display_name is null or char_length(display_name) between 1 and 40
);

create unique index if not exists profiles_username_key on public.profiles (username);

-- Reserved names (kept in sync with RESERVED_USERNAMES in src/lib/social/username.ts).
create table if not exists public.reserved_usernames (
  name text primary key
);

insert into public.reserved_usernames (name) values
  ('admin'), ('administrator'), ('dusk'), ('support'), ('root'), ('api'), ('login'), ('logout'),
  ('signup'), ('help'), ('settings'), ('me'), ('null'), ('undefined'), ('system'), ('moderator'),
  ('mod'), ('staff'), ('official'), ('people'), ('profile'), ('dashboard'), ('training'), ('food'),
  ('progress'), ('auth'), ('owner')
on conflict (name) do nothing;

alter table public.reserved_usernames enable row level security;
revoke all on table public.reserved_usernames from anon, authenticated;

-- Username is permanent once set. API callers other than service_role are
-- blocked; a SQL-editor session (no JWT) and service_role may change it.
create or replace function public.dusk_username_permanent()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.username is not null
     and new.username is distinct from old.username
     and coalesce(auth.role(), '') in ('authenticated', 'anon') then
    raise exception 'Your username is permanent and cannot be changed.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke execute on function public.dusk_username_permanent() from public, anon, authenticated;

drop trigger if exists profiles_username_permanent on public.profiles;
create trigger profiles_username_permanent
  before update of username on public.profiles
  for each row execute function public.dusk_username_permanent();

-- ---------------------------------------------------------------- username RPCs

-- Claim a username (and optionally a display name). Idempotent when the caller
-- already owns exactly this username. Returns the stored (lowercase) username.
create or replace function public.claim_username(u text, display text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid  uuid := auth.uid();
  norm text := lower(btrim(coalesce(u, '')));
  disp text := nullif(btrim(coalesce(display, '')), '');
  cur  text;
begin
  if uid is null then
    raise exception 'Sign in to choose a username.' using errcode = '28000';
  end if;
  if not public.is_active_user() then
    raise exception 'This account is not active.' using errcode = '42501';
  end if;
  if left(norm, 1) = '@' then
    norm := substr(norm, 2);
  end if;
  if not (
    norm ~ '^[a-z0-9_.]{3,20}$'
    and left(norm, 1) <> '.'
    and right(norm, 1) <> '.'
    and strpos(norm, '..') = 0
  ) then
    raise exception 'Usernames are 3-20 characters: letters, numbers, _ and . (no dot at the start or end, no "..").'
      using errcode = '22023';
  end if;
  if exists (select 1 from public.reserved_usernames r where r.name = norm) then
    raise exception 'That username is reserved. Try another.' using errcode = '22023';
  end if;
  if disp is not null and char_length(disp) > 40 then
    raise exception 'Display name can be at most 40 characters.' using errcode = '22023';
  end if;

  select p.username into cur from public.profiles p where p.id = uid for update;
  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;
  if cur is not null then
    if cur = norm then
      if disp is not null then
        update public.profiles p set display_name = disp where p.id = uid;
      end if;
      return cur;
    end if;
    raise exception 'You already have a username (@%). Usernames are permanent.', cur
      using errcode = 'P0001';
  end if;

  begin
    update public.profiles p
       set username = norm,
           display_name = coalesce(disp, p.display_name)
     where p.id = uid;
  exception when unique_violation then
    raise exception 'That username is taken. Try another.' using errcode = '23505';
  end;
  return norm;
end;
$$;

-- Change the display name (username stays). Empty -> cleared.
create or replace function public.set_display_name(display text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  disp text := nullif(btrim(coalesce(display, '')), '');
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'Sign in with an active account.' using errcode = '42501';
  end if;
  if disp is not null and char_length(disp) > 40 then
    raise exception 'Display name can be at most 40 characters.' using errcode = '22023';
  end if;
  update public.profiles p set display_name = disp where p.id = auth.uid();
end;
$$;

-- Exact-match lookup of an active user by username (availability check and
-- "add person"). Never returns email, role or status.
create or replace function public.lookup_username(u text)
returns table (id uuid, username text, display_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.username, p.display_name
  from public.profiles p
  where (select public.is_active_user())
    and p.username = lower(btrim(u))
    and p.status = 'active'
  limit 1;
$$;

-- ---------------------------------------------------------------- shares

create table if not exists public.shares (
  owner_id   uuid not null references auth.users (id) on delete cascade,
  viewer_id  uuid not null references auth.users (id) on delete cascade,
  workouts   boolean not null default true,
  live       boolean not null default true,
  body       boolean not null default false,
  nutrition  boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (owner_id, viewer_id),
  constraint shares_not_self check (owner_id <> viewer_id)
);

create index if not exists shares_viewer_idx on public.shares (viewer_id);

alter table public.shares enable row level security;

drop policy if exists shares_select_owner on public.shares;
create policy shares_select_owner on public.shares
  for select to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_active_user()));

drop policy if exists shares_select_viewer on public.shares;
create policy shares_select_viewer on public.shares
  for select to authenticated
  using (viewer_id = (select auth.uid()) and (select public.is_active_user()));

drop policy if exists shares_insert_owner on public.shares;
create policy shares_insert_owner on public.shares
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select public.is_active_user()));

drop policy if exists shares_update_owner on public.shares;
create policy shares_update_owner on public.shares
  for update to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_active_user()))
  with check (owner_id = (select auth.uid()) and (select public.is_active_user()));

drop policy if exists shares_delete_owner on public.shares;
create policy shares_delete_owner on public.shares
  for delete to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_active_user()));

revoke all on table public.shares from anon, authenticated;
grant select, insert, delete on table public.shares to authenticated;
-- Owners may flip scopes only; owner_id / viewer_id are fixed after insert.
grant update (workouts, live, body, nutrition) on table public.shares to authenticated;

-- ---------------------------------------------------------------- share RPCs

-- Share with a user by username (insert, or update scopes if already shared).
create or replace function public.share_with(
  username  text,
  workouts  boolean default true,
  live      boolean default true,
  body      boolean default false,
  nutrition boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  uid    uuid := auth.uid();
  norm   text := lower(btrim(coalesce(share_with.username, '')));
  target uuid;
  mine   text;
  n      int;
begin
  if uid is null or not public.is_active_user() then
    raise exception 'Sign in with an active account.' using errcode = '42501';
  end if;
  if left(norm, 1) = '@' then
    norm := substr(norm, 2);
  end if;

  select p.username into mine from public.profiles p where p.id = uid;
  if mine is null then
    raise exception 'Choose your username before sharing.' using errcode = 'P0001';
  end if;

  select p.id into target
  from public.profiles p
  where p.username = norm and p.status = 'active';
  if target is null then
    raise exception 'No one has the username @%.', norm using errcode = 'P0002';
  end if;
  if target = uid then
    raise exception 'That is your own username.' using errcode = '22023';
  end if;

  select count(*) into n from public.shares s where s.owner_id = uid;
  if n >= 50 and not exists (select 1 from public.shares s where s.owner_id = uid and s.viewer_id = target) then
    raise exception 'You can share with at most 50 people.' using errcode = 'P0001';
  end if;

  insert into public.shares as s (owner_id, viewer_id, workouts, live, body, nutrition)
  values (
    uid, target,
    coalesce(share_with.workouts, true), coalesce(share_with.live, true),
    coalesce(share_with.body, false), coalesce(share_with.nutrition, false)
  )
  on conflict (owner_id, viewer_id) do update
    set workouts = excluded.workouts,
        live = excluded.live,
        body = excluded.body,
        nutrition = excluded.nutrition;
end;
$$;

-- People I share with (owner view), with their public name only.
create or replace function public.my_shares()
returns table (
  viewer_id uuid, username text, display_name text,
  workouts boolean, live boolean, body boolean, nutrition boolean, created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.viewer_id, p.username, p.display_name, s.workouts, s.live, s.body, s.nutrition, s.created_at
  from public.shares s
  join public.profiles p on p.id = s.viewer_id
  where s.owner_id = (select auth.uid())
    and (select public.is_active_user())
  order by p.username nulls last;
$$;

-- People who share with me (viewer view). Revoked owners and owners without a
-- username are hidden.
create or replace function public.my_viewable_profiles()
returns table (
  id uuid, username text, display_name text,
  workouts boolean, live boolean, body boolean, nutrition boolean, shared_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.username, p.display_name, s.workouts, s.live, s.body, s.nutrition, s.created_at
  from public.shares s
  join public.profiles p on p.id = s.owner_id
  where s.viewer_id = (select auth.uid())
    and (select public.is_active_user())
    and p.status = 'active'
    and p.username is not null
  order by p.username;
$$;

-- Does the caller (auth.uid()) have `scope` on `owner`'s data? Owner must be
-- active. scope: 'workouts' | 'live' | 'body' | 'nutrition'.
create or replace function public.can_view(owner uuid, scope text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.shares s
    join public.profiles o on o.id = s.owner_id and o.status = 'active'
    where s.owner_id = can_view.owner
      and s.viewer_id = auth.uid()
      and case can_view.scope
            when 'workouts' then s.workouts
            when 'live' then s.live
            when 'body' then s.body
            when 'nutrition' then s.nutrition
            else false
          end
  );
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.claim_username(text, text)',
    'public.set_display_name(text)',
    'public.lookup_username(text)',
    'public.share_with(text, boolean, boolean, boolean, boolean)',
    'public.my_shares()',
    'public.my_viewable_profiles()',
    'public.can_view(uuid, text)'
  ]
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end
$$;

-- ---------------------------------------------------------------- shared-read policies
-- Additional permissive SELECT policies; the own-row policies stay as they are.

-- Workout history (any status) with `workouts`; only live sessions with `live`.
drop policy if exists sessions_select_shared on public.sessions;
create policy sessions_select_shared on public.sessions
  for select to authenticated
  using (
    user_id <> (select auth.uid())
    and (select public.is_active_user())
    and (
      public.can_view(user_id, 'workouts')
      or (status in ('in_progress', 'paused') and public.can_view(user_id, 'live'))
    )
  );

drop policy if exists session_exercises_select_shared on public.session_exercises;
create policy session_exercises_select_shared on public.session_exercises
  for select to authenticated
  using (
    user_id <> (select auth.uid())
    and (select public.is_active_user())
    and (
      public.can_view(user_id, 'workouts')
      or (
        public.can_view(user_id, 'live')
        and exists (
          select 1 from public.sessions ss
          where ss.user_id = session_exercises.user_id
            and ss.id = session_exercises.session_id
            and ss.status in ('in_progress', 'paused')
        )
      )
    )
  );

drop policy if exists sets_select_shared on public.sets;
create policy sets_select_shared on public.sets
  for select to authenticated
  using (
    user_id <> (select auth.uid())
    and (select public.is_active_user())
    and (
      public.can_view(user_id, 'workouts')
      or (
        public.can_view(user_id, 'live')
        and exists (
          select 1 from public.sessions ss
          where ss.user_id = sets.user_id
            and ss.id = sets.session_id
            and ss.status in ('in_progress', 'paused')
        )
      )
    )
  );

-- Exercise library rows (names, load type) are needed for live and history.
drop policy if exists exercises_select_shared on public.exercises;
create policy exercises_select_shared on public.exercises
  for select to authenticated
  using (
    user_id <> (select auth.uid())
    and (select public.is_active_user())
    and (public.can_view(user_id, 'workouts') or public.can_view(user_id, 'live'))
  );

drop policy if exists programs_select_shared on public.programs;
create policy programs_select_shared on public.programs
  for select to authenticated
  using (
    user_id <> (select auth.uid())
    and (select public.is_active_user())
    and public.can_view(user_id, 'workouts')
  );

drop policy if exists bodyweights_select_shared on public.bodyweights;
create policy bodyweights_select_shared on public.bodyweights
  for select to authenticated
  using (
    user_id <> (select auth.uid())
    and (select public.is_active_user())
    and public.can_view(user_id, 'body')
  );

drop policy if exists measurements_select_shared on public.measurements;
create policy measurements_select_shared on public.measurements
  for select to authenticated
  using (
    user_id <> (select auth.uid())
    and (select public.is_active_user())
    and public.can_view(user_id, 'body')
  );

drop policy if exists food_entries_select_shared on public.food_entries;
create policy food_entries_select_shared on public.food_entries
  for select to authenticated
  using (
    user_id <> (select auth.uid())
    and (select public.is_active_user())
    and public.can_view(user_id, 'nutrition')
  );
