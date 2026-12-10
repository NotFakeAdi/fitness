/**
 * Post-sign-in redirect target from a `next` query param. Only same-origin
 * relative paths pass; anything else falls back to the dashboard.
 *
 * Rejects control characters (the URL parser strips tab / newline, so
 * "/\t/evil.com" would become "//evil.com"), backslashes, protocol-relative
 * "//host" and anything that resolves off-origin. Auth pages are never a
 * target (they would loop). Shared by the login card, the auth server actions
 * and /auth/callback.
 */
const BASE = "http://dusk.invalid";
export const DEFAULT_NEXT = "/dashboard";

export function safeNextPath(raw: string | null | undefined): string {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 2000) return DEFAULT_NEXT;
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) return DEFAULT_NEXT;
  if (!raw.startsWith("/") || raw.startsWith("//")) return DEFAULT_NEXT;
  let url: URL;
  try {
    url = new URL(raw, BASE);
  } catch {
    return DEFAULT_NEXT;
  }
  if (url.origin !== BASE) return DEFAULT_NEXT;
  const path = url.pathname;
  if (path === "/login" || path.startsWith("/auth/")) return DEFAULT_NEXT;
  return `${path}${url.search}${url.hash}`;
}
