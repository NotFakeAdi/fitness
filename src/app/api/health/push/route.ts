import { authenticate, errorJson, json, readBody, serverError } from "@/lib/health-bridge/server/http";
import { isValidTimeZone } from "@/lib/health-bridge/server/parse";
import { applyPush, pushSchema } from "@/lib/health-bridge/server/push";
import { supabaseBridgeStore } from "@/lib/health-bridge/server/supabase-store";

/**
 * POST /api/health/push  HealthPushPayload as JSON (Authorization: Bearer <token>), at most 1 MB.
 * Returns HealthPushResult. Re-sending the same data is safe (merged / deduplicated).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 1024 * 1024;

export async function POST(request: Request) {
  try {
    const r = await authenticate(request);
    if (r instanceof Response) return r;
    const text = await readBody(request, MAX_BYTES);
    if (text instanceof Response) return text;

    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return errorJson(400, "bad_json", "Body must be JSON.");
    }
    const p = pushSchema.safeParse(raw);
    if (!p.success) {
      const issue = p.error.issues[0];
      return errorJson(400, "bad_request", `Invalid payload${issue ? ` at ${issue.path.join(".") || "(root)"}: ${issue.message}` : ""}.`);
    }

    const tz = isValidTimeZone(p.data.timeZone) ? p.data.timeZone : r.auth.timeZone;
    const result = await applyPush(supabaseBridgeStore(r.db), { userId: r.auth.userId, tz, nowIso: new Date().toISOString() }, p.data);
    return json(result);
  } catch (e) {
    return serverError("push", e);
  }
}
