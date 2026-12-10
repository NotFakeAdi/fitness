import { buildPull, toWire } from "@/lib/health-bridge/server/pull";
import { authenticate, json, serverError } from "@/lib/health-bridge/server/http";
import { supabaseBridgeStore } from "@/lib/health-bridge/server/supabase-store";

/**
 * GET /api/health/pull  (Authorization: Bearer <token>)
 * Items for the "Dusk → Health" Shortcut: HealthPullResponse (src/lib/health-bridge/contract.ts).
 * Nothing is marked sent until POST /api/health/ack { cursor } with this response's cursor.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const r = await authenticate(request);
    if (r instanceof Response) return r;
    const { auth, db } = r;
    const store = supabaseBridgeStore(db);
    const { response, pending } = await buildPull(store, {
      userId: auth.userId,
      cursor: auth.pullCursor,
      backfillFrom: auth.backfillFrom,
      nutritionThrough: auth.nutritionThrough,
      tz: auth.timeZone,
      nowMs: Date.now(),
    });
    await store.setPending(auth.userId, pending);
    return json(toWire(response));
  } catch (e) {
    return serverError("pull", e);
  }
}
