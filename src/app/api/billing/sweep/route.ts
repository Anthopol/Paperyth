import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { sweep } from "@/lib/payments/service";

export const dynamic = "force-dynamic";

/** Daily job (GitHub Action): lapsed paid plans go back to Free. Needs the keep-alive secret. */
export async function POST(req: NextRequest) {
  const secret = env.keepaliveSecret();
  if (!secret || req.headers.get("x-keepalive-secret") !== secret) return NextResponse.json({ error: "not_found" }, { status: 404 });
  try {
    return NextResponse.json({ ok: true, ...(await sweep()) });
  } catch (e) {
    console.error("[billing] sweep", e);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
