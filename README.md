# Dusk

A personal fitness OS that runs in the browser. Dusk logs training, food,
bodyweight, measurements, cardio and recovery check-ins, and turns them into
progress analytics. It is **local-first**: everything lives in this browser's
IndexedDB and works offline. Cloud sync through your own Supabase project is
optional.

Live: <https://fitness-pearl-eight.vercel.app>

## Features

- **Training** — the owner's PPL powerbuilding programme (`src/lib/seed/program.ts`)
  with a programme editor, a rotation that suggests the next day (any session,
  an empty workout or a rest day can still be picked), a live workout logger
  with rest timer, and a pure **progression engine**
  (`src/lib/training/progression.ts`) that only *recommends* load changes:
  nothing in the programme changes until you accept. Workout history and
  per-exercise history charts.
- **Exercise library** — 113 built-in exercises with setup, cues and common
  mistakes, plus custom exercises. Images come from the public-domain
  [free-exercise-db](https://github.com/yuhonas/free-exercise-db).
- **Food diary** — your own foods and saved meals, quick add, daily targets.
  Each entry stores a frozen **snapshot** of the food at log time, so editing a
  food later never rewrites past days.
- **Progress** — strength, bodyweight (weekly averages, rate of change),
  measurements, cardio, recovery check-ins and progress photos; reports,
  calendar and timeline views.
- **Data** — JSON backup export/restore, CSV exports, optional Supabase sync
  with conflict resolution, storage usage.
- **PWA** — installable, with a service worker that caches visited pages and
  exercise images (production builds only by default).

## Tech stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript · Tailwind CSS 4 ·
Dexie (IndexedDB) · Supabase (optional sync) · Radix UI · Motion · Recharts ·
Zod · Vitest + fake-indexeddb.

> This Next.js version has breaking changes from older releases. Read
> `AGENTS.md` and the guides in `node_modules/next/dist/docs/` before changing
> framework code.

## Project structure

```
src/
  app/          Thin route files: each renders one feature component
  components/   App shell (nav, sync indicator, service worker) and UI primitives (ui/)
  features/     Screens per area: training, exercises, food, progress, profile, data
  lib/          Pure logic and data access: db.ts (Dexie), repo.ts (all writes),
                training/, food/, progress/, exercises/, backup/, sync/, seed/
supabase/
  migrations/   0001_init.sql: tables + Row Level Security for sync;
                0002 accounts/admin, 0003 service_role grants, 0004 abuse limits
docs/           SYNC.md (sync, backup, offline), UPGRADE-PLAN.md
public/         sw.js (service worker), icons/
scripts/        generate-icons.mjs
```

All writes go through `src/lib/repo.ts`, which stamps `updatedAt` / `rev` and
queues an outbox op in the same IndexedDB transaction.

## Setup

Requires Node 24.

```sh
npm install
npm run dev
```

Then open <http://localhost:3000>. On first start Dusk seeds only reference
data (default settings, the exercise library, the programme); it never creates
workouts, food or body data.

### Environment variables

All optional. Copy [`.env.example`](.env.example) to `.env.local`:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL (sync) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon / publishable key, never the service-role key |
| `NEXT_PUBLIC_ENABLE_SW_DEV` | `1` registers the service worker under `next dev` |

Without the Supabase variables the app is device-only and says so ("This
device only" in the sync indicator and on the Data page). `NEXT_PUBLIC_*`
values are inlined at build time: restart the dev server or rebuild after
changing them.

### Database (optional sync)

Run `supabase/migrations/0001_init.sql` in the Supabase SQL editor (or
`supabase db push`), set the auth redirect URL, then sign in under
**Profile → Data & backup**. Full steps, and how sync, conflicts and backups
work: [docs/SYNC.md](docs/SYNC.md).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / serve it |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm test` | Vitest, all suites once (`npm run test:watch` to watch) |
| `npm run check` | typecheck + lint + test |
| `npm run test:e2e` | Playwright end-to-end smoke tests |

## Testing

Unit tests sit next to the code as `src/**/*.test.ts` and run in Node with
Vitest. `vitest.setup.ts` loads `fake-indexeddb/auto`, so code that uses Dexie
runs against an in-memory IndexedDB; give each test its own database with
`__setDb(new FitnessDB("test-..."))` from `src/lib/db.ts` (or `freshDb()` from
`src/lib/sync/test-utils.ts`, which also has an in-memory Supabase remote).

```sh
npm test
```

### End-to-end tests

Three Playwright smoke tests in `e2e/` drive the real app in Chromium: a
workout (plate calculator, completed sets, finish, history), a food entry
(daily totals, persisted across a reload) and a backup export (checked with
the app's own validator, plus the food CSV). Each test runs in a fresh browser
context, so it starts from an empty IndexedDB and never touches your own data;
requests to Open Food Facts are blocked.

```sh
npx playwright install chromium   # once
npm run test:e2e
```

The tests reuse a dev server already running on port 3101, or start one
(`npm run dev -- -p 3101`). Point them elsewhere with `E2E_BASE_URL`.

## Deployment

Vercel deploys `main` automatically on every push. Set the Supabase variables
in the Vercel project settings to enable sync in production.

## Data honesty rules

- No invented data. Nothing is seeded except settings defaults, the exercise
  library and the programme transcribed from the owner's coach file.
- Unknown is `null`, never 0 or a guess (a missing nutrient, a starting load
  that still needs calibrating). Totals report how many values were unknown.
- Progress photos stay on the device. They are never synced; only a backup
  file with "Include progress photos" protects them.
- Without sync, data is on this device only and the app says so. Export
  backups.
