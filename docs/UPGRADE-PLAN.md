# Upgrade plan (from the owner, 2026-12-10)

You are working on a local-first Next.js + TypeScript + Supabase PWA fitness app.
Before making any edits, read `AGENTS.md`, `README.md`, `docs/SYNC.md`, and `package.json` to align with the existing conventions, styling, and test setup.

Execute the following upgrades in strict sequential phases. After EACH phase, run typecheck (`tsc --noEmit`), lint, and the full Vitest suite (`npm test`), fixing any regressions before moving to the next phase.

## Global architectural rules
1. Preserve the clean separation of concerns: keep `src/app/` routes thin, UI in `src/features/`, and pure domain logic in `src/lib/`.
2. Preserve offline-first behavior: every new feature must degrade gracefully offline and persist through `src/lib/db.ts` + the outbox/sync layer (`src/lib/sync/`).
3. Keep components modular and readable—do not bloat existing large files.
4. Add or update unit tests in Vitest for all new pure logic.

## Phase 1: Performance & structural refactors
1. Lazy-load exercise seed data:
   - `src/lib/seed/exercises.ts` (~87 KB) should NOT be bundled into the initial client chunk.
   - Update `src/lib/bootstrap.ts` (and any other importers) to dynamically `import('./seed/exercises')` only when the local database actually needs seeding.
   - Verify `src/lib/exercises/seed.test.ts` still passes.
2. Break down oversized UI files into focused sub-modules (preserve exact behavior and exports):
   - `src/components/ui/index.tsx`: split primitives into individual files under `src/components/ui/` and re-export them from `index.tsx` so existing imports don't break.
   - `src/features/progress/sheets.tsx`: split each sheet into its own file under `src/features/progress/sheets/` with a barrel export.
   - `src/features/training/workout-screen.tsx`: extract logical sub-sections (e.g., header/controls, exercise list, session modals) into sibling files in `src/features/training/`.
   - `src/features/profile/settings-view.tsx` and `src/features/progress/strength-tab.tsx`: extract self-contained sections into smaller subcomponents.

## Phase 2: Harden auth & first-login sync merge
Audit `src/features/data/sync-card.tsx`, `src/lib/sync/engine.ts`, and `src/lib/sync/runtime.ts`:
- Guarantee that signing in for the first time with existing offline/local data NEVER wipes or overwrites local workouts, food logs, or settings with an empty remote account.
- If both local IndexedDB and remote Supabase contain data on first login, surface a clear user choice (Merge keeping newest / Keep local / Keep cloud) or route conflicting records cleanly into `src/features/data/conflicts-card.tsx`.
- On sign-out, make local data retention explicit (keep on device vs. wipe) and ensure pending outbox items cannot leak into a different user's account on subsequent sign-in.
- Add Vitest coverage in `src/lib/sync/engine.test.ts` for: (a) populated local + empty remote, (b) empty local + populated remote, (c) populated local + populated remote with overlapping IDs.

## Phase 3: Gym UX — plate calculator, wake lock & haptics
1. Visual barbell plate calculator:
   - Pure plate breakdown logic in `src/lib/training/loads.ts` (plus Vitest tests) supporting kg and lb via `src/lib/settings.ts` and `src/lib/units.ts`.
   - Default bar 20 kg / 45 lb, selectable in the UI (15 kg / 35 lb bar, EZ bar, custom).
   - Standard plates [25, 20, 15, 10, 5, 2.5, 1.25] kg or [45, 35, 25, 10, 5, 2.5] lb, greedy per-side breakdown, clearly indicating any remainder if the target isn't exact.
   - UI in `src/features/training/plate-calculator.tsx`; compact trigger next to the weight input in `src/features/training/exercise-card.tsx` for barbell/plate-loaded exercises.
2. Screen wake lock & rest timer feedback:
   - `useWakeLock(enabled: boolean)` hook in `src/features/training/hooks.ts` using `navigator.wakeLock.request('screen')`, re-acquiring on `visibilitychange`, failing silently when unsupported.
   - Enable automatically during active workouts in `workout-screen.tsx`; release on finish/cancel.
   - In `rest-timer.tsx`, `navigator.vibrate([120, 60, 120])` (when supported) and a subtle Web Audio API chime (no audio assets) when the timer hits 0.
   - Toggles for wake lock, sound, haptics in `settings-view.tsx`, persisted via `src/lib/settings.ts`.

## Phase 4: Barcode scanner & Open Food Facts search
- `src/lib/food/open-food-facts.ts`: barcode lookup (`GET https://world.openfoodfacts.org/api/v2/product/{barcode}.json`) and remote text search fallback when local results in `food-search.tsx` are insufficient.
- Map external results into the existing food schema (`src/lib/types.ts`) with per-100g macros and serving size when present.
- Cache any selected external food into IndexedDB so repeat logs work offline and sync normally.
- Barcode scan button in `food-search.tsx` using `BarcodeDetector` with graceful fallback (manual barcode entry or lightweight scanner fallback for iOS Safari).
- Offline: skip remote queries silently, search local foods only.
- Unit tests for response normalization and edge cases (missing macros, invalid barcodes).

## Phase 5: E2E smoke tests
Playwright with a minimal config and 3 reliable smoke tests:
1. Start a workout → log sets (including the plate calculator) → finish → verify it appears in `/training/history`.
2. Log a food entry in `/food` → verify daily macro totals update and persist across reload.
3. Export a backup from `/profile/data` and verify the exported payload is valid.

## Final deliverable
After all phases pass typecheck, lint, Vitest and Playwright: a concise summary of files added/modified per phase, any schema or settings migrations, and remaining edge cases / manual checks (e.g. Wake Lock / BarcodeDetector on physical iOS/Android).
