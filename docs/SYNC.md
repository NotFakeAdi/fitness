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
  of `supabase/migrations/0001_init.sql` → Run. Then do the same, in order, for
  `0002_auth_admin.sql`, `0003_service_role_grants.sql` and `0004_security.sql`
  (abuse limits on the log tables; see [SECURITY.md](../SECURITY.md)).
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

Open **Profile → Data & backup**, sign in, and the first sync starts. If both
this device and the account already hold data, sync pauses and asks how to
combine them (see "First sync of an account on this device" below); nothing on
the device is overwritten or deleted by signing in. Do the same on your other
devices with the same account.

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
5. The local record has an unsynced change that belongs to a **different**
   account than the one signed in → left alone; that change is kept for its own
   account (see "Accounts and pending changes" below).

**Conflicts** are listed on the Data page with a field-by-field comparison:

- **Keep this device:** the local record is re-stamped with
  `rev = max(local, cloud) + 1` and uploaded, replacing the cloud copy.
- **Use cloud version:** the cloud copy replaces the local one and the local
  change is discarded.

### First sync of an account on this device

Code: `src/lib/sync/first-sync.ts`, driven by `runtime.ts`. Signing in never
moves data by itself. The first time an account syncs on a device (and again
whenever the device last synced with a *different* account), sync runs a
read-only **pre-flight** first:

- **This device's data** = records with an unsynced change that may go into
  this account (made while signed in as this account, or while signed out).
  Records that are already in some cloud (no pending change, for example data
  pulled from a previous account) are not counted and are never uploaded here.
- **Cloud data** = every row of the account.
- Untouched reference data is ignored on both sides: the seeded settings,
  programme and built-in exercises while still at rev 1 and never edited.
  Deleted records are not counted.

Then:

| This device | Cloud | What happens |
| --- | --- | --- |
| nothing | nothing | Sync starts. |
| data | nothing | Everything on this device is uploaded. Nothing is deleted. (If the device last synced with a *different* account, you are asked first, see below.) |
| nothing | data | Everything is downloaded. Nothing is uploaded back except untouched seeds the cloud lacks. |
| data | data | **Sync pauses** ("Sync paused · choose" in the sync indicator, a card at the top of Data & backup) until you choose. |

The three choices, applied per record that exists on both sides with different
content (records on only one side are always kept, except as noted):

- **Merge, keeping the newest:** an edited copy beats an untouched first version
  (rev 1); two untouched copies: later `updatedAt` wins, then higher `rev`;
  **edited on both sides → Conflicts card**, nothing overwritten, that record
  does not upload until you pick.
- **Keep this device:** this device's copy wins and is uploaded (re-stamped with
  `rev = max + 1` and a fresh `updatedAt` when it was not already newer, so
  every other device accepts it).
- **Keep cloud:** the cloud copy wins locally and nothing in the cloud is
  changed. Records only on this device are kept and uploaded, unless you tick
  **"Also remove records that only exist on this device"** (default off), which
  deletes them locally without uploading. Built-in reference data is never
  removed and photos are never touched.

Untouched reference seeds always take the cloud copy, whatever the choice.
The decision is stored per account (`meta sync:firstSync:<userId>`), and a
choice is stored *before* anything moves (`sync:firstSyncPending:<userId>`) so a
failed or interrupted first sync resumes with the same choice instead of
asking again. Once done, the device remembers the account as its last account
(`sync:userId`) and later sign-ins of that account sync straight away.

### Accounts and pending changes (outbox ownership)

Every outbox op belongs to exactly one **owner**: a Supabase user id, or
`"local"` for changes made while signed out (or before sync was set up).
Code: `src/lib/sync/account.ts`.

1. Writes do not stamp an owner. An op without `owner` belongs to the device's
   current owner (`meta sync:owner`: the signed-in user id, or `"local"`).
2. Whenever the owner changes (sign-in, sign-out, another account), every
   untagged op is first stamped with the **outgoing** owner. So a change made
   while signed in as A stays A's, even after A signs out.
3. A sync cycle for account B pushes **only B's ops**. Ops of any other account
   stay queued (shown as "Kept for another account" on the Data page) and are
   pushed the next time that account signs in on this device. Pulls for B never
   overwrite a record that has another account's pending change.
4. Signed-out (`"local"`) changes move into an account only:
   - automatically, when the account signing in is the one this device last
     synced with (it is the same person's offline work); or
   - by the first-sync choice. If the device last synced with a *different*
     account, sync pauses and asks even when the new account's cloud is empty:
     **Add them to this account** (Merge / Keep this device) moves them in;
     **Keep cloud** / **Keep them for the previous account** leaves them queued
     for the account the device last synced with. On a device that never
     synced, Keep cloud moves the surviving ones in (there is no other owner).
5. If you edit, while signed in as B, a record that still has A's pending
   change, the new change replaces A's queued one and belongs to B (one op per
   record).

Devices from before ownership existed: untagged ops are treated as belonging
to the last synced account (`sync:userId`), or to `"local"` if there is none.

### Signing out

Sign out (Data page) first tries to upload this account's pending changes, then
asks what to do with the data on this device:

- **Keep data on this device** (default): nothing is deleted. Pending changes
  stay queued for this account (rule 2 above) and are never sent to another
  account.
- **Remove this account's data from this device:** clears every synced table,
  the whole outbox (including changes queued for other accounts or made while
  signed out; the dialog shows how many would be lost), pull cursors,
  conflicts and account bookkeeping, then reloads so first-run setup seeds the
  default settings, programme and exercise library again. The cloud is not
  touched. The device id and the last-backup time are kept. **Progress photos
  are kept** unless you also tick "Also delete progress photos" (they are never
  synced, so that deletes their only copy).

Signing in with a different account on the same device without removing data
first: the previous account's synced records remain visible on this device
alongside the new account's data, but they are not uploaded into the new
account (they have no pending change). Use "Remove this account's data" or a
separate browser profile to keep accounts fully apart.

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
