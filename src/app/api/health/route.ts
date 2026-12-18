import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * Keep-alive: a GitHub Action calls this every 3 days so the free Supabase
 * project doesn't pause. With the secret header it pings the DB; without it,
 * it only reports that the app is up.
 */
export async function GET(req: NextRequest) {
  const secret = env.keepaliveSecret();
  const authorized = Boolean(secret && req.headers.get("x-keepalive-secret") === secret);
  if (!authorized) return NextResponse.json({ ok: true, db: "skipped" });
  try {
    const { error } = await createAdminClient().from("app_settings").select("key", { head: true, count: "exact" });
    if (error) throw error;
    return NextResponse.json({ ok: true, db: "ok", at: new Date().toISOString() });
  } catch (e) {
    return NextResponse.json({ ok: false, db: "error", error: (e as Error).message }, { status: 503 });
  }
}
