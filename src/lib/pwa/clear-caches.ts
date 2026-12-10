/**
 * Delete every Cache Storage entry the service worker made (dusk-*), so pages
 * cached while one person was signed in are never shown to the next person on
 * a shared device. Called on sign-out and account deletion. Never throws; the
 * worker refills static assets on the next visit.
 */
export async function clearOfflineCaches(): Promise<void> {
  try {
    if (typeof caches === "undefined") return;
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith("dusk-")).map((k) => caches.delete(k)));
  } catch {
    // Cache Storage unavailable (private mode, old browser): nothing to clear.
  }
}
