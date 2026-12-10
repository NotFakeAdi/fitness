export { isSyncConfigured, supabaseHost } from "./client";
export { resolveConflict } from "./engine";
export { type FirstSyncChoice, type FirstSyncPreflight, type TableCounts } from "./first-sync";
export { listConflicts, type SyncConflict } from "./meta";
export {
  chooseFirstSync, flushOnUnload, requestSync, signInWithMagicLink, signInWithPassword, signOut, signUpWithPassword, startSync, syncNow,
  type SignOutOptions,
} from "./runtime";
export { deriveState, getSyncSnapshot, relativeTime, useNow, useSyncStatus, type SyncState, type SyncStatus } from "./status";
export { SYNC_TABLES, TABLE_LABEL, type SyncTable } from "./tables";
