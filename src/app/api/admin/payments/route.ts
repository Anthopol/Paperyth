import { json } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { getSettings } from "@/lib/settings";

/** Payments overview: master switch, gateways, subscriptions and the webhook event log. */
export const GET = withAdmin(async ({ db }) => {
  const [settings, { data: subs }, { data: events }, { data: payments }] = await Promise.all([
    getSettings(),
    db.from("subscriptions").select("*").order("created_at", { ascending: false }).limit(200),
    db.from("billing_events").select("id, gateway, event_id, type, status, error, processed_at, created_at").order("created_at", { ascending: false }).limit(200),
    db.from("payments").select("*").order("created_at", { ascending: false }).limit(200),
  ]);
  return json({ enabled: settings.payments_enabled, gateways: settings.active_gateways, graceDays: settings.grace_days, subscriptions: subs ?? [], events: events ?? [], payments: payments ?? [] });
});
