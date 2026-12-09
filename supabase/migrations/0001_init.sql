-- Dusk: cloud mirror of the local IndexedDB tables (see docs/SYNC.md).
--
-- Design notes
-- * The device is the source of truth; this database is a sync target and backup.
-- * Ids come from the client and are text: most are uuids, but seeded rows use
--   slugs ("back-squat", "program-ppl-block-1", "settings"). Every table is keyed
--   by (user_id, id) so two users can both own a row called "settings".
-- * Foreign keys are composite (user_id, <ref>) and DEFERRABLE INITIALLY DEFERRED,
--   so parents and children written in one transaction never trip over ordering.
--   The client also pushes parent tables before child tables.
-- * Rows are never hard-deleted by the app: deleted_at is a soft delete. There is
--   no DELETE policy, so the API cannot delete rows at all.
-- * server_updated_at is set by a trigger on every insert/update (clock_timestamp)
--   and is the pull cursor. Clients never set it.
-- * device_id records which device wrote the row last; a device ignores its own
--   echoes when pulling.
-- * Progress photos are NOT synced: they stay on the device (no table here).
--
-- Requires PostgreSQL 15+ (ON DELETE SET NULL (column) syntax). New Supabase
-- projects run 15 or later.

-- ---------------------------------------------------------------- helpers

create or replace function public.dusk_touch_server_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.server_updated_at := clock_timestamp();
  return new;
end;
$$;

-- ---------------------------------------------------------------- settings

create table public.settings (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  rev integer not null default 1,
  device_id text,
  server_updated_at timestamptz not null default now(),

  profile jsonb not null default '{}'::jsonb,
  weight_unit text not null check (weight_unit in ('kg', 'lb')),
  mass_unit text not null check (mass_unit in ('g', 'oz')),
  timezone text not null,
  goals jsonb not null default '{}'::jsonb,
  nutrition_targets jsonb not null default '{}'::jsonb,
  rest jsonb not null default '{}'::jsonb,
  notifications jsonb not null default '{}'::jsonb,
  appearance jsonb not null default '{}'::jsonb,
  measurement_sites text[] not null default '{}',
  training jsonb not null default '{}'::jsonb,

  primary key (user_id, id)
);

-- ---------------------------------------------------------------- exercises

create table public.exercises (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  rev integer not null default 1,
  device_id text,
  server_updated_at timestamptz not null default now(),

  name text not null,
  aliases text[] not null default '{}',
  category text not null check (category in ('compound', 'isolation')),
  pattern text not null,
  primary_muscles text[] not null default '{}',
  secondary_muscles text[] not null default '{}',
  equipment text not null,
  load_type text not null check (load_type in ('weight', 'plates', 'assisted', 'bodyweight')),
  media_id text,
  media_note text,
  setup text[] not null default '{}',
  instructions text[] not null default '{}',
  mistakes text[] not null default '{}',
  variations text[] not null default '{}',
  is_custom boolean not null default false,

  primary key (user_id, id)
);

-- ---------------------------------------------------------------- programmes

create table public.programs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  rev integer not null default 1,
  device_id text,
  server_updated_at timestamptz not null default now(),

  name text not null,
  start_date date not null,
  weeks integer not null,
  calibration_weeks integer[] not null default '{}',
  deload_week integer not null,
  active boolean not null default false,
  days jsonb not null default '[]'::jsonb, -- the rotation is a document (days -> exercises)
  rules text[] not null default '{}',
  source text not null default '',

  primary key (user_id, id)
);

-- ---------------------------------------------------------------- workouts

create table public.sessions (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  rev integer not null default 1,
  device_id text,
  server_updated_at timestamptz not null default now(),

  program_id text,
  program_day_id text, -- id inside programs.days (jsonb), no FK
  program_day_order integer,
  name text not null,
  date_key date not null,
  program_week integer,
  is_calibration boolean not null default false,
  is_deload boolean not null default false,
  status text not null check (status in ('scheduled', 'in_progress', 'paused', 'interrupted', 'completed', 'abandoned')),
  started_at timestamptz,
  ended_at timestamptz,
  active_ms bigint not null default 0,
  paused_ms bigint not null default 0,
  interrupted_ms bigint not null default 0,
  segment_started_at timestamptz,
  last_seen_at timestamptz,
  current_exercise_id text,
  rest_timer jsonb,
  notes text not null default '',
  safety_ack boolean not null default false,
  stopped_for_safety boolean not null default false,

  primary key (user_id, id),
  foreign key (user_id, program_id) references public.programs (user_id, id)
    on delete set null (program_id) deferrable initially deferred
);

create table public.session_exercises (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  rev integer not null default 1,
  device_id text,
  server_updated_at timestamptz not null default now(),

  session_id text not null,
  exercise_id text not null,
  program_exercise_id text,
  sort_order integer not null,
  role text not null check (role in ('main', 'accessory')),
  prescription jsonb, -- snapshot of the programme prescription at start
  notes text not null default '',
  rest_sec integer not null,

  primary key (user_id, id),
  foreign key (user_id, session_id) references public.sessions (user_id, id)
    on delete cascade deferrable initially deferred,
  foreign key (user_id, exercise_id) references public.exercises (user_id, id)
    deferrable initially deferred
);

create table public.sets (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  rev integer not null default 1,
  device_id text,
  server_updated_at timestamptz not null default now(),

  session_id text not null,
  workout_exercise_id text not null,
  exercise_id text not null,
  sort_order integer not null,
  kind text not null check (kind in ('warmup', 'top', 'backoff', 'working')),
  target_weight double precision,
  target_rep_min integer,
  target_rep_max integer,
  target_rir double precision,
  weight double precision,
  reps integer,
  rir double precision,
  completed_at timestamptz,
  is_pr boolean not null default false,

  primary key (user_id, id),
  foreign key (user_id, session_id) references public.sessions (user_id, id)
    on delete cascade deferrable initially deferred,
  foreign key (user_id, workout_exercise_id) references public.session_exercises (user_id, id)
    on delete cascade deferrable initially deferred,
  foreign key (user_id, exercise_id) references public.exercises (user_id, id)
    deferrable initially deferred
);

create table public.recommendations (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  rev integer not null default 1,
  device_id text,
  server_updated_at timestamptz not null default now(),

  program_id text not null,
  program_exercise_id text not null, -- id inside programs.days (jsonb), no FK
  exercise_id text not null,
  kind text not null check (kind in ('increase', 'hold', 'reduce', 'deload', 'info')),
  from_weight double precision,
  to_weight double precision,
  reason text not null default '',
  based_on_session_ids text[] not null default '{}',
  status text not null check (status in ('pending', 'accepted', 'dismissed')),
  decided_at timestamptz,

  primary key (user_id, id),
  foreign key (user_id, program_id) references public.programs (user_id, id)
    on delete cascade deferrable initially deferred,
  foreign key (user_id, exercise_id) references public.exercises (user_id, id)
    deferrable initially deferred
);

-- ---------------------------------------------------------------- food

create table public.foods (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  rev integer not null default 1,
  device_id text,
  server_updated_at timestamptz not null default now(),

  name text not null,
  brand text,
  serving_qty double precision not null,
  serving_unit text not null,
  serving_grams double precision,
  -- nutrients per (serving_qty serving_unit); null = unknown, never 0
  calories double precision,
  protein double precision,
  carbs double precision,
  fat double precision,
  fiber double precision,
  micros jsonb not null default '{}'::jsonb,
  source text not null check (source in ('manual', 'label', 'imported')),
  source_note text,
  favorite boolean not null default false,
  archived boolean not null default false,
  last_used_at timestamptz,

  primary key (user_id, id)
);

create table public.meals (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  rev integer not null default 1,
  device_id text,
  server_updated_at timestamptz not null default now(),

  name text not null,
  items jsonb not null default '[]'::jsonb, -- [{ foodId, quantity, unit }]
  favorite boolean not null default false,
  last_used_at timestamptz,

  primary key (user_id, id)
);

create table public.food_entries (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  rev integer not null default 1,
  device_id text,
  server_updated_at timestamptz not null default now(),

  date_key date not null,
  logged_at timestamptz not null,
  food_id text, -- null for quick add
  meal_id text,
  group_label text,
  quantity double precision not null,
  unit text not null,
  snapshot jsonb not null, -- frozen copy of the food at log time; totals come from this
  client_op_id text not null,

  primary key (user_id, id),
  unique (user_id, client_op_id),
  foreign key (user_id, food_id) references public.foods (user_id, id)
    on delete set null (food_id) deferrable initially deferred,
  foreign key (user_id, meal_id) references public.meals (user_id, id)
    on delete set null (meal_id) deferrable initially deferred
);

-- ---------------------------------------------------------------- body & recovery

create table public.bodyweights (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  rev integer not null default 1,
  device_id text,
  server_updated_at timestamptz not null default now(),

  date_key date not null,
  measured_at timestamptz not null,
  weight_kg double precision not null,
  note text not null default '',

  primary key (user_id, id)
);

create table public.measurements (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  rev integer not null default 1,
  device_id text,
  server_updated_at timestamptz not null default now(),

  date_key date not null,
  measured_at timestamptz not null,
  site text not null,
  value_cm double precision not null,
  note text not null default '',

  primary key (user_id, id)
);

create table public.cardio (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  rev integer not null default 1,
  device_id text,
  server_updated_at timestamptz not null default now(),

  date_key date not null,
  started_at timestamptz,
  session_id text,
  type text not null,
  duration_min double precision not null,
  distance_km double precision,
  incline_pct double precision,
  resistance double precision,
  speed_kmh double precision,
  avg_hr double precision,
  notes text not null default '',

  primary key (user_id, id),
  foreign key (user_id, session_id) references public.sessions (user_id, id)
    on delete set null (session_id) deferrable initially deferred
);

create table public.checkins (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  rev integer not null default 1,
  device_id text,
  server_updated_at timestamptz not null default now(),

  date_key date not null,
  sleep_hours double precision,
  sleep_quality double precision,
  energy double precision,
  soreness double precision,
  readiness double precision,
  notes text not null default '',

  primary key (user_id, id)
);

-- ---------------------------------------------------------------- triggers, RLS, indexes

do $$
declare
  t text;
begin
  foreach t in array array[
    'settings', 'exercises', 'programs', 'sessions', 'session_exercises', 'sets', 'recommendations',
    'foods', 'meals', 'food_entries', 'bodyweights', 'measurements', 'cardio', 'checkins'
  ]
  loop
    -- pull cursor
    execute format(
      'create trigger %I before insert or update on public.%I
         for each row execute function public.dusk_touch_server_updated_at()',
      t || '_server_updated_at', t);
    execute format(
      'create index %I on public.%I (user_id, server_updated_at)',
      t || '_user_server_updated_idx', t);

    -- row level security: own rows only; no delete policy (soft deletes)
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select to authenticated
         using ((select auth.uid()) = user_id)',
      t || '_select_own', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated
         with check ((select auth.uid()) = user_id)',
      t || '_insert_own', t);
    execute format(
      'create policy %I on public.%I for update to authenticated
         using ((select auth.uid()) = user_id)
         with check ((select auth.uid()) = user_id)',
      t || '_update_own', t);

    execute format('revoke all on table public.%I from anon', t);
    execute format('revoke delete, truncate on table public.%I from authenticated', t);
    execute format('grant select, insert, update on table public.%I to authenticated', t);
  end loop;
end
$$;

-- Lookup indexes for foreign keys and common joins.
create index sessions_program_idx on public.sessions (user_id, program_id);
create index session_exercises_session_idx on public.session_exercises (user_id, session_id);
create index session_exercises_exercise_idx on public.session_exercises (user_id, exercise_id);
create index sets_session_idx on public.sets (user_id, session_id);
create index sets_workout_exercise_idx on public.sets (user_id, workout_exercise_id);
create index sets_exercise_idx on public.sets (user_id, exercise_id);
create index recommendations_program_idx on public.recommendations (user_id, program_id);
create index recommendations_exercise_idx on public.recommendations (user_id, exercise_id);
create index food_entries_food_idx on public.food_entries (user_id, food_id);
create index food_entries_meal_idx on public.food_entries (user_id, meal_id);
create index food_entries_date_idx on public.food_entries (user_id, date_key);
create index cardio_session_idx on public.cardio (user_id, session_id);
