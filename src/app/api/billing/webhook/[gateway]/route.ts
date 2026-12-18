import { NextResponse, type NextRequest } from "next/server";
import { gatewayParam } from "@/lib/validation/billing";
import { processWebhook } from "@/lib/payments/service";

export const dynamic = "force-dynamic";

/**
 * Gateway webhooks. The signature is checked on the raw body before anything else;
 * events are stored unique by (gateway, event id), so repeats are ignored.
 * Works even while payments are switched off, so existing subscriptions stay correct.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ gateway: string }> }) {
  const p = gatewayParam.safeParse(await ctx.params);
  if (!p.success) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const raw = await req.text();
  if (raw.length > 1_000_000) return NextResponse.json({ error: "too_large" }, { status: 413 });
  try {
    const r = await processWebhook(p.data.gateway, raw, req.headers);
    return NextResponse.json(r.body, { status: r.status });
  } catch (e) {
    console.error("[billing] webhook", e);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
