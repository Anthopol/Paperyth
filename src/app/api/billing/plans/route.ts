import { json, withErrors } from "@/lib/api";
import { requirePayments } from "@/lib/payments/service";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { mergeEntitlements } from "@/lib/entitlements";

/** Public plans with their active prices on active gateways (404 while payments are off). */
export const GET = withErrors(async () => {
  await requirePayments();
  const settings = await getSettings();
  const db = createAdminClient();
  const [{ data: plans }, { data: prices }] = await Promise.all([
    db.from("plans").select("id, name, description, entitlements, sort").eq("active", true).eq("is_public", true).order("sort"),
    db.from("plan_prices").select("id, plan_id, gateway, currency, interval, amount_minor").eq("active", true),
  ]);
  const live = ((prices ?? []) as { plan_id: string; gateway: string }[]).filter((p) => settings.active_gateways.includes(p.gateway));
  return json({
    plans: ((plans ?? []) as { id: string; entitlements: Record<string, unknown> }[]).map((p) => ({
      ...p,
      entitlements: mergeEntitlements(p.entitlements, null),
      prices: live.filter((x) => x.plan_id === p.id),
    })),
  });
});
