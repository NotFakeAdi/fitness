import { z } from "zod";
import { authenticate, errorJson, json, readBody, serverError } from "@/lib/health-bridge/server/http";

/**
 * POST /api/health/ack  { "cursor": "<cursor from the last pull>" }  (Authorization: Bearer <token>)
 * Confirms the last pull was logged in Health: its items are never sent again and the cursor
 * moves forward. 200 { ok: true }; 409 { error: "stale_cursor" } when the cursor is not the one
 * the latest pull returned (pull again). The cursor may also be sent as ?cursor=.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const body = z.object({ cursor: z.string().min(1).max(64) });

export async function POST(request: Request) {
  try {
    const r = await authenticate(request);
    if (r instanceof Response) return r;
    const text = await readBody(request, 4096);
    if (text instanceof Response) return text;

    let cursor: string | null = new URL(request.url).searchParams.get("cursor");
    if (text.trim()) {
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        return errorJson(400, "bad_json", "Body must be JSON: { \"cursor\": \"...\" }.");
      }
      const p = body.safeParse(raw);
      if (!p.success) return errorJson(400, "bad_request", "Body must be { \"cursor\": \"...\" } with the cursor from the last pull.");
      cursor = p.data.cursor;
    }
    if (!cursor || cursor.length > 64) return errorJson(400, "bad_request", "Missing cursor.");

    const { data, error } = await r.db.rpc("health_bridge_ack", { p_user: r.auth.userId, p_cursor: cursor });
    if (error) throw new Error(`health_bridge_ack: ${error.message}`);
    if (data === "ok") return json({ ok: true });
    if (data === "stale") return errorJson(409, "stale_cursor", "That cursor is not from the latest pull. Pull again.");
    return errorJson(401, "unauthorized", "Token no longer exists.");
  } catch (e) {
    return serverError("ack", e);
  }
}
