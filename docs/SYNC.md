# Sync, backup and offline

Dusk is **local-first**. Every screen reads and writes IndexedDB in the browser
(Dexie, `src/lib/db.ts`). The app works fully without a network and without any
account. Cloud sync is optional; you bring your own free Supabase project.

**Honest summary**

| Setup | Where your data is | Backed up? |
| --- | --- | --- |
| No env vars, or signed out | This browser only | **No.** Export a backup file. |
| Env vars set and signed in | This browser + your Supabase database | Yes, except progress photos |
| Backup file exported | Wherever you saved the file | Yes, as of the export time |

The sync indicator (sidebar / top bar) always shows which case you are in.
"This device only" means exactly that.

---

## 1. Create a free Supabase project

1. Sign up at <https://supabase.com> and create a new project (free tier).
   Pick a region near you and save the database password somewhere safe.
2. Wait until the project is ready.

## 2. Create the tables

Either:

- **SQL editor (easiest):** Dashboard → SQL Editor → New query → paste the whole
  of `supabase/migrations/0001_init.sql` → Run.
- **CLI:** install the Supabase CLI, then from the repo root:

  ```sh
  supabase login
  supabase link --project-ref <your-project-ref>
  supabase db push
  ```

The migration creates one table per synced local table, with Row Level Security
on every table (each user can only select / insert / update their own rows;
there is no delete policy because the app only soft-deletes).

## 3. Configure auth

Dashboard → Authentication → URL Configuration:

- **Site URL:** where you run Dusk, e.g. `https://dusk.example.com` or `http://localhost:3101`.
- **Redirect URLs:** add `<your origin>/profile/data` (magic links land there).

Email sign-in is on by default. Dusk offers both an email link and
email + password. With "Confirm email" on (the default), new password accounts
must click the confirmation email once.

## 4. Set the environment variables

Copy `.env.example` to `.env.local` and fill in, from Dashboard → Project
Settings → API:

```sh
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon / publishable key>
```

Use the **anon** key only, never the service-role key. Restart `next dev` or
rebuild: `NEXT_PUBLIC_*` values are baked in at build time. On a host such as
Vercel, set the same two variables in the project settings.

## 5. Sign in

Open **Profile → Data & backup**, sign in, and the first sync starts. Do the
same on your other devices with the same account.

---

## How sync works

Code: `src/lib/sync/` (engine.ts = data movement, runtime.ts = scheduling and
auth, mappers.ts = camelCase ↔ snake_case, remote.ts = Supabase adapter).

**Writes.** Every write goes through `src/lib/repo.ts`, which stamps
`updatedAt`, increments `rev` and adds an *outbox* op in the same IndexedDB
transaction. A crash can never save a record without queuing it.

**Push.** The outbox is drained parents-first (settings → exercises → programs →
foods → meals → sessions → session exercises → sets → recommendations → food
entries → bodyweights → measurements → cardio → check-ins), so foreign keys on
the server are always satisfied. Each batch is an upsert keyed by
`(user_id, id)`, so retrying the same op never creates a duplicate. An op is
removed only after the server accepted it. On failure the op stays, its
`attempts` and `lastError` are updated, and the engine backs off exponentially
with jitter (about 2 s, 4 s, 8 s, … up to 5 min). One bad row is isolated so it
cannot block the rest.

**When it runs.** On start and sign-in, every 30 s, 2.5 s after local writes
(debounced), when the browser comes back online, when the tab becomes visible,
and as a last-chance push (keepalive) when the tab is hidden or closed. Only
one tab syncs at a time (Web Locks). "Sync now" on the Data page skips the
backoff.

**Pull.** Before pushing, each table fetches rows whose `server_updated_at`
(set by a database trigger) is newer than the stored cursor, re-reading a 10 s
overlap so rows committed out of order are not missed. Pulled rows are written
straight into IndexedDB and are **never** queued back to the outbox. Each row
records the `device_id` that wrote it, so a device ignores its own echoes.

**Merging an incoming row:**

1. Not on this device → added.
2. Same data as the local copy → metadata adopted, nothing else.
3. Local copy has **no** unsynced change → last writer wins: later `updatedAt`,
   ties broken by higher `rev`.
4. Local copy **has** an unsynced change and the data differs → **conflict**.
   Nothing is overwritten and that record stops uploading until you choose.
   (Exception: an untouched seeded record, rev 1 and never edited, simply takes
   the cloud copy. That keeps a fresh device from reporting a conflict for every
   built-in exercise.)

**Conflicts** are listed on the Data page with a field-by-field comparison:

- **Keep this device:** the local record is re-stamped with
  `rev = max(local, cloud) + 1` and uploaded, replacing the cloud copy.
- **Use cloud version:** the cloud copy replaces the local one and the local
  change is discarded.

**Accounts.** Signing out never deletes local data; pending changes are pushed
first if possible. Signing in with a *different* account on the same device
resets the pull cursors and then uploads this device's data into that account
too (it is one person's app; use a separate browser profile to keep accounts
apart).

## Backup files

Profile → Data & backup → **Export backup** downloads a JSON file
(`format: "dusk-backup", version: 1`) with every synced table, soft-deleted rows
included. Progress photos can be included as base64 (the page shows their size
first). The time of the last export is shown on the page.

**Restore** validates the file (zod; other formats and newer versions are
rejected), shows how many records per table would be added, updated or left
alone, and then merges by id: a record from the file replaces the local one only
when it is newer (later `updatedAt`, tie-break `rev`). Nothing is deleted.
Restored records keep their original timestamps, get `rev ≥ local rev + 1`, and
are queued in the outbox, so they sync like any other change.

**CSV exports** (workout sets with exercise names and dates, food log with
nutrients computed from each entry's snapshot, bodyweight, measurements,
cardio, check-ins) are for spreadsheets, not for restoring.

## Offline / PWA

- `src/app/manifest.ts` + `public/icons/*` (generated by
  `node scripts/generate-icons.mjs`) make Dusk installable.
- `public/sw.js` caches visited pages (network-first, offline fallback to the
  cached page or the app shell), `/_next/static` and images, including the
  exercise images from `raw.githubusercontent.com/yuhonas/free-exercise-db`
  (stale-while-revalidate). It only registers in production builds, or under
  `next dev` with `NEXT_PUBLIC_ENABLE_SW_DEV=1`. When a new version is
  deployed, an "Update available · Reload" toast appears.
- The app asks once for persistent storage (`navigator.storage.persist()`); the
  Data page shows usage and whether the browser granted it.

## Limits (read these)

- **Progress photos are never synced.** They stay in this browser. Only a backup
  file with "Include progress photos" protects them.
- Without sync, clearing site data, a browser reset or a lost phone loses
  everything not in a backup file. Safari may clear site data after weeks
  without a visit unless Dusk is installed to the home screen.
- Conflicts are per record, not per field: you keep one whole version.
- Clock skew between devices affects last-writer-wins for records that were not
  edited on both sides. Conflicts are still detected whenever both sides changed.
- Hard deletes made directly in the database are not propagated; the app only
  uses soft deletes (`deleted_at`).
- The free Supabase tier pauses projects after a week of inactivity; the app
  keeps working locally and resumes syncing once the project is restored.
