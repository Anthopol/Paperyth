import { json, withUser } from "@/lib/api";
import { requirePayments } from "@/lib/payments/service";
import { getEntitlements } from "@/lib/entitlements";

/** The signed-in user's plan, subscription and payment history (404 while payments are off). */
export const GET = withUser(async ({ supabase, user }) => {
  await requirePayments();
  const [{ data: up }, { data: subs }, { data: pays }, entitlements] = await Promise.all([
    supabase.from("user_plans").select("plan_id, status, current_period_end").eq("user_id", user.id).maybeSingle(),
    supabase.from("subscriptions").select("id, gateway, status, current_period_end, cancel_at_period_end, past_due_since, plan_price_id, gateway_subscription_id").eq("user_id", user.id).order("created_at", { ascending: false }).limit(1),
    supabase.from("payments").select("id, reference, gateway, amount_minor, currency, status, created_at").eq("user_id", user.id).neq("status", "pending").order("created_at", { ascending: false }).limit(50),
    getEntitlements(user.id),
  ]);
  const planId = (up as { plan_id?: string } | null)?.plan_id ?? "free";
  const { data: plan } = await supabase.from("plans").select("id, name, description").eq("id", planId).maybeSingle();
  const sub = ((subs ?? []) as { gateway_subscription_id: string | null }[])[0] ?? null;
  return json({
    plan: plan ?? { id: planId, name: planId, description: null },
    status: (up as { status?: string } | null)?.status ?? "active",
    currentPeriodEnd: (up as { current_period_end?: string | null } | null)?.current_period_end ?? null,
    subscription: sub ? { ...sub, gateway_subscription_id: undefined, manageable: Boolean(sub.gateway_subscription_id) } : null,
    payments: pays ?? [],
    entitlements,
  });
});
