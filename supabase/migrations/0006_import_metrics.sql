-- Dusk: imported workout data (Hevy CSV, Apple Health / Bevel / Apple Watch).
--
-- What this adds
-- * A nullable `metrics jsonb` column on sessions, sets and cardio. It carries
--   data native logging does not capture: source app, heart rate, calories,
--   effort score, HR zones (sessions / cardio) and RPE, timed or distance sets,
--   source set type (sets). Native records leave it null.
-- * A size cap on each column, consistent with 0004: added NOT VALID, so it is
--   enforced for new rows and existing rows are not rechecked.
--
-- Clients only send `metrics` when it has a value, so a project that has not
-- run this migration yet keeps syncing native records.
--
-- RLS is unchanged: the columns live on tables already limited to own rows.
--
-- Safe to re-run: add column if not exists / drop constraint if exists.

alter table public.sessions add column if not exists metrics jsonb;
alter table public.sets add column if not exists metrics jsonb;
alter table public.cardio add column if not exists metrics jsonb;

alter table public.sessions drop constraint if exists sessions_metrics_size;
alter table public.sessions
  add constraint sessions_metrics_size check (metrics is null or octet_length(metrics::text) <= 8000) not valid;

alter table public.sets drop constraint if exists sets_metrics_size;
alter table public.sets
  add constraint sets_metrics_size check (metrics is null or octet_length(metrics::text) <= 2000) not valid;

alter table public.cardio drop constraint if exists cardio_metrics_size;
alter table public.cardio
  add constraint cardio_metrics_size check (metrics is null or octet_length(metrics::text) <= 8000) not valid;
