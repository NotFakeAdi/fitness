import { createHash } from "node:crypto";

/** 'dusk_' + 64 hex chars, as create_health_token() (migration 0007) makes them. */
export const TOKEN_RE = /^dusk_[0-9a-f]{64}$/;

/** sha256 hex of the token text; equals Postgres encode(sha256(convert_to(tok, 'UTF8')), 'hex'). */
export const hashToken = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");

/** The token from "Authorization: Bearer <token>", or null when missing / malformed. */
export function bearerToken(header: string | null | undefined): string | null {
  if (!header) return null;
  const m = header.trim().match(/^Bearer\s+(\S+)$/i);
  if (!m) return null;
  const tok = m[1].trim();
  return TOKEN_RE.test(tok) ? tok : null;
}
