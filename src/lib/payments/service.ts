import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSetting, getSettings } from "@/lib/settings";
import { HttpError } from "@/lib/errors";
import { env } from "@/lib/env";
import { sendEmail } from "@/lib/email/send";
import { getGateway } from "./index";
import { addInterval, formatMoney, planExpired, type UserPlanState } from "./lifecycle";
import type { BillingEvent, PlanPrice } from "./types";

type Db = ReturnType<typeof createAdminClient>;
type Price = PlanPrice & { active: boolean };
type Sub = {
  id: string;
  user_id: string;
  gateway: string;
  gateway_subscription_id: string | null;
  gateway_customer_id: string | null;
  plan_price_id: string | null;
  status: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  past_due_since: string | null;
  created_at: string;
};

const LIVE = ["active", "past_due", "incomplete"];
/** An unpaid checkout for the same price is reused for this long (Paystack links stay valid). */
export const CHECKOUT_REUSE_MS = 30 * 60_000;

/** Throws 404 unless payments are switched on (checkout, pricing and the billing page). */
export async function requirePayments() {
  if (!(await getSetting("payments_enabled"))) throw new HttpError(404, "not_found", "Not found");
}

async function must<T>(p: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data;
}

async function findPrice(db: Db, gateway: string, by: { priceId?: unknown; planCode?: string | null }): Promise<Price | null> {
  if (typeof by.priceId === "string" && by.priceId) {
    const { data } = await db.from("plan_prices").select("*").eq("id", by.priceId).maybeSingle();
    if (data) return data as Price;
  }
  if (by.planCode) {
    const { data } = await db.from("plan_prices").select("*").eq("gateway", gateway).eq("gateway_plan_code", by.planCode).limit(1);
    const row = (data as Price[] | null)?.[0];
    if (row) return row;
  }
  return null;
}

/** Who an event belongs to: our metadata, then a known customer code, then the email. */
async function resolveUser(db: Db, gateway: string, ev: Pick<BillingEvent, "metadata" | "customerCode" | "email" | "subscriptionCode">): Promise<string | null> {
  const metaId = typeof ev.metadata.user_id === "string" ? ev.metadata.user_id : null;
  if (metaId) {
    const { data } = await db.from("profiles").select("id").eq("id", metaId).maybeSingle();
    if (data) return metaId;
  }
  if (ev.subscriptionCode) {
    const { data } = await db.from("subscriptions").select("user_id").eq("gateway", gateway).eq("gateway_subscription_id", ev.subscriptionCode).maybeSingle();
    if (data) return (data as { user_id: string }).user_id;
  }
  if (ev.customerCode) {
    const { data } = await db.from("subscriptions").select("user_id").eq("gateway", gateway).eq("gateway_customer_id", ev.customerCode).limit(1);
    const row = (data as { user_id: string }[] | null)?.[0];
    if (row) return row.user_id;
  }
  if (ev.email) {
    const { data } = await db.from("profiles").select("id").ilike("email", ev.email.replace(/[%_]/g, "")).limit(1);
    const row = (data as { id: string }[] | null)?.[0];
    if (row) return row.id;
  }
  return null;
}

async function subByCode(db: Db, gateway: string, code: string | null): Promise<Sub | null> {
  if (!code) return null;
  const { data } = await db.from("subscriptions").select("*").eq("gateway", gateway).eq("gateway_subscription_id", code).maybeSingle();
  return (data as Sub | null) ?? null;
}

async function latestLiveSub(db: Db, userId: string, gateway?: string): Promise<Sub | null> {
  let q = db.from("subscriptions").select("*").eq("user_id", userId).in("status", LIVE);
  if (gateway) q = q.eq("gateway", gateway);
  const { data } = await q.order("created_at", { ascending: false }).limit(1);
  return ((data as Sub[] | null) ?? [])[0] ?? null;
}

async function setUserPlan(db: Db, userId: string, patch: Partial<UserPlanState>) {
  const { data } = await db.from("user_plans").select("user_id").eq("user_id", userId).maybeSingle();
  if (data) await must(db.from("user_plans").update(patch).eq("user_id", userId));
  else await must(db.from("user_plans").insert({ user_id: userId, plan_id: "free", status: "active", overrides: {}, ...patch }));
}

async function notify(db: Db, userId: string, body: string) {
  await db.from("notifications").insert({ user_id: userId, kind: "billing", body });
}

/** Puts the user on the price's plan now (upgrades take effect immediately). */
export async function activate(
  db: Db,
  o: { userId: string; gateway: string; price: Price; customerCode: string | null; subscriptionCode: string | null; periodEnd: Date },
) {
  let sub = (await subByCode(db, o.gateway, o.subscriptionCode)) ?? (await latestLiveSub(db, o.userId, o.gateway));
  // A live sub with a different code is another subscription (e.g. a plan change): start a new row.
  if (sub && o.subscriptionCode && sub.gateway_subscription_id && sub.gateway_subscription_id !== o.subscriptionCode) sub = null;
  const patch = {
    status: "active",
    plan_price_id: o.price.id,
    current_period_end: o.periodEnd.toISOString(),
    past_due_since: null,
    cancel_at_period_end: false,
    ...(o.customerCode ? { gateway_customer_id: o.customerCode } : {}),
    ...(o.subscriptionCode ? { gateway_subscription_id: o.subscriptionCode } : {}),
  };
  if (sub) await must(db.from("subscriptions").update(patch).eq("id", sub.id));
  else await must(db.from("subscriptions").insert({ user_id: o.userId, gateway: o.gateway, ...patch }));
  if (o.subscriptionCode) await retireOtherSubs(db, o.userId, o.gateway, o.subscriptionCode);
  await setUserPlan(db, o.userId, { plan_id: o.price.plan_id, status: "active", current_period_end: o.periodEnd.toISOString() });
}

/**
 * After a plan change the old subscription would keep renewing at the gateway
 * and charge the card twice. Stops every other live subscription of the user,
 * at the gateway and here. A gateway error is kept on the row for the admin
 * (the new plan still applies; the webhook for the old one is then ignored).
 */
async function retireOtherSubs(db: Db, userId: string, gateway: string, keepCode: string) {
  const { data } = await db.from("subscriptions").select("*").eq("user_id", userId).in("status", LIVE);
  const others = ((data as Sub[] | null) ?? []).filter((x) => x.gateway_subscription_id !== keepCode);
  for (const old of others) {
    let error: string | null = null;
    if (old.gateway_subscription_id) {
      try {
        const gw = getGateway(old.gateway ?? gateway);
        if (!gw) throw new Error("gateway unconfigured");
        await gw.cancelSubscription(old.gateway_subscription_id);
      } catch (e) {
        error = (e as Error).message.slice(0, 300);
      }
    }
    await must(db.from("subscriptions").update({ status: "canceled", cancel_at_period_end: true, ...(error ? { last_error: error } : {}) }).eq("id", old.id));
  }
}

/** Back to Free; the user keeps their admin overrides. */
export async function downgrade(db: Db, userId: string, why: string) {
  await setUserPlan(db, userId, { plan_id: "free", status: "active", current_period_end: null });
  await db.from("subscriptions").update({ status: "canceled" }).eq("user_id", userId).in("status", LIVE);
  await notify(db, userId, why);
}

/** A successful charge (first payment or renewal). Idempotent by reference. */
export async function recordCharge(
  db: Db,
  gateway: string,
  o: { reference: string; userId: string; price: Price; amountMinor: number | null; currency: string | null; customerCode: string | null; subscriptionCode: string | null; nextPaymentDate: string | null; raw: unknown },
  now = new Date(),
): Promise<{ already: boolean }> {
  const { data: existing } = await db.from("payments").select("id, status").eq("reference", o.reference).maybeSingle();
  if ((existing as { status?: string } | null)?.status === "success") return { already: true };
  const row = { user_id: o.userId, gateway, reference: o.reference, amount_minor: o.amountMinor, currency: o.currency, status: "success", plan_price_id: o.price.id, raw: o.raw ?? null };
  if (existing) await must(db.from("payments").update(row).eq("id", (existing as { id: string }).id));
  else await must(db.from("payments").insert(row));
  const next = o.nextPaymentDate ? new Date(o.nextPaymentDate) : null;
  const periodEnd = next && !Number.isNaN(next.getTime()) && next > now ? next : addInterval(now, o.price.interval);
  await activate(db, { userId: o.userId, gateway, price: o.price, customerCode: o.customerCode, subscriptionCode: o.subscriptionCode, periodEnd });
  const [{ data: plan }, { data: profile }] = await Promise.all([
    db.from("plans").select("name").eq("id", o.price.plan_id).maybeSingle(),
    db.from("profiles").select("email").eq("id", o.userId).maybeSingle(),
  ]);
  const planName = (plan as { name?: string } | null)?.name ?? o.price.plan_id;
  const amount = formatMoney(o.amountMinor ?? o.price.amount_minor, o.currency ?? o.price.currency);
  await notify(db, o.userId, `Payment received: ${amount} for ${planName}. Thank you.`);
  const email = (profile as { email?: string | null } | null)?.email;
  if (email) await sendEmail(email, "receipt", { planName, amount, reference: o.reference });
  return { already: false };
}

export type HandleResult = { status: "processed" | "ignored"; note?: string };

/** Applies one verified, normalised webhook event. */
export async function handleEvent(db: Db, gateway: string, ev: BillingEvent, raw: unknown, now = new Date()): Promise<HandleResult> {
  switch (ev.type) {
    case "charge.success": {
      if (!ev.reference) return { status: "ignored", note: "no reference" };
      const userId = await resolveUser(db, gateway, ev);
      const { data: pay } = await db.from("payments").select("plan_price_id").eq("reference", ev.reference).maybeSingle();
      const price = await findPrice(db, gateway, { priceId: ev.metadata.plan_price_id ?? (pay as { plan_price_id?: string } | null)?.plan_price_id, planCode: ev.planCode });
      if (!userId || !price) return { status: "ignored", note: !userId ? "unknown customer" : "unknown price" };
      const r = await recordCharge(db, gateway, { reference: ev.reference, userId, price, amountMinor: ev.amountMinor, currency: ev.currency, customerCode: ev.customerCode, subscriptionCode: ev.subscriptionCode, nextPaymentDate: ev.nextPaymentDate, raw }, now);
      return { status: "processed", note: r.already ? "already recorded" : undefined };
    }
    case "subscription.create": {
      const userId = await resolveUser(db, gateway, ev);
      const price = await findPrice(db, gateway, { planCode: ev.planCode });
      if (!userId || !price || !ev.subscriptionCode) return { status: "ignored", note: "unmatched subscription" };
      const next = ev.nextPaymentDate ? new Date(ev.nextPaymentDate) : addInterval(now, price.interval);
      await activate(db, { userId, gateway, price, customerCode: ev.customerCode, subscriptionCode: ev.subscriptionCode, periodEnd: next });
      return { status: "processed" };
    }
    case "subscription.not_renew":
    case "subscription.disable": {
      const sub = await subByCode(db, gateway, ev.subscriptionCode);
      if (!sub) return { status: "ignored", note: "unknown subscription" };
      const disabled = ev.type === "subscription.disable";
      await must(db.from("subscriptions").update({ cancel_at_period_end: true, ...(disabled ? { status: "canceled" } : {}) }).eq("id", sub.id));
      // An old subscription ending after a plan change must not touch the new plan.
      const { data: others } = await db.from("subscriptions").select("id").eq("user_id", sub.user_id).in("status", ["active", "past_due"]).neq("id", sub.id).eq("cancel_at_period_end", false);
      if ((others as unknown[] | null)?.length) return { status: "processed", note: "superseded subscription" };
      // The plan stays until the paid period ends (downgrades happen at period end).
      await setUserPlan(db, sub.user_id, { status: "canceled", current_period_end: sub.current_period_end });
      if (disabled && (!sub.current_period_end || new Date(sub.current_period_end) <= now)) {
        await downgrade(db, sub.user_id, "Your subscription ended. You're on the Free plan now.");
      } else if (!disabled) {
        await notify(db, sub.user_id, `Your subscription won't renew. Your plan stays active until ${sub.current_period_end?.slice(0, 10) ?? "the end of the period"}.`);
      }
      return { status: "processed" };
    }
    case "invoice.payment_failed": {
      const sub = await subByCode(db, gateway, ev.subscriptionCode);
      if (!sub) return { status: "ignored", note: "unknown subscription" };
      await must(db.from("subscriptions").update({ status: "past_due", past_due_since: sub.past_due_since ?? now.toISOString() }).eq("id", sub.id));
      await setUserPlan(db, sub.user_id, { status: "past_due", current_period_end: sub.current_period_end ?? now.toISOString() });
      const grace = await getSetting("grace_days");
      await notify(db, sub.user_id, `A renewal payment failed. Update your card within ${grace} days to keep your plan.`);
      return { status: "processed" };
    }
    default:
      return { status: "ignored", note: `unhandled ${ev.rawType}` };
  }
}

/**
 * Verifies, stores (idempotently, unique by gateway + event id) and applies a webhook.
 * Returns the HTTP status to answer with: 2xx stops the gateway retrying.
 */
export async function processWebhook(gatewayId: string, rawBody: string, headers: Headers, now = new Date()): Promise<{ status: number; body: Record<string, unknown> }> {
  const gw = getGateway(gatewayId);
  if (!gw) return { status: 404, body: { error: "not_found" } };
  if (!gw.verifyWebhook(rawBody, headers)) return { status: 401, body: { error: "invalid_signature" } };
  let ev: BillingEvent;
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
    ev = gw.parseEvent(rawBody);
  } catch {
    return { status: 400, body: { error: "invalid_payload" } };
  }
  const db = createAdminClient();
  const { data: inserted, error } = await db.from("billing_events").insert({ gateway: gatewayId, event_id: ev.eventId, type: ev.rawType, payload, status: "received" }).select("id").single();
  let eventRowId = (inserted as { id: string } | null)?.id ?? null;
  if (error) {
    if ((error as { code?: string }).code !== "23505") throw error;
    const { data: prev } = await db.from("billing_events").select("id, status").eq("gateway", gatewayId).eq("event_id", ev.eventId).maybeSingle();
    const p = prev as { id: string; status: string } | null;
    if (!p || p.status !== "failed") return { status: 200, body: { ok: true, duplicate: true } };
    eventRowId = p.id; // a failed event is retried
  }
  try {
    const r = await handleEvent(db, gatewayId, ev, payload, now);
    await db.from("billing_events").update({ status: r.status, error: r.note ?? null, processed_at: now.toISOString() }).eq("id", eventRowId);
    return { status: 200, body: { ok: true, ...r } };
  } catch (e) {
    await db.from("billing_events").update({ status: "failed", error: (e as Error).message.slice(0, 500) }).eq("id", eventRowId);
    return { status: 500, body: { error: "processing_failed" } };
  }
}

/** Moves lapsed plans back to Free (past_due beyond the grace period, canceled past period end). */
export async function sweep(now = new Date()): Promise<{ checked: number; downgraded: number }> {
  const db = createAdminClient();
  const grace = await getSetting("grace_days");
  const { data } = await db.from("user_plans").select("user_id, plan_id, status, current_period_end").neq("plan_id", "free").in("status", ["past_due", "canceled"]);
  const rows = (data ?? []) as (UserPlanState & { user_id: string })[];
  let downgraded = 0;
  for (const up of rows) {
    if (!planExpired(up, grace, now)) continue;
    await downgrade(db, up.user_id, up.status === "past_due" ? "We couldn't renew your plan, so you're on the Free plan now. You can subscribe again any time." : "Your subscription ended. You're on the Free plan now.");
    downgraded++;
  }
  return { checked: rows.length, downgraded };
}

// ───────────────────────────── user actions ─────────────────────────────

/** Starts checkout for a price and records a pending payment. */
export async function startCheckout(user: { id: string; email: string | null }, priceId: string) {
  await requirePayments();
  if (!user.email) throw new HttpError(400, "email_required", "Your account needs an email address to pay");
  const db = createAdminClient();
  const settings = await getSettings();
  const price = (await findPrice(db, "", { priceId })) as Price | null;
  if (!price || !price.active) throw new HttpError(404, "not_found", "That price isn't available");
  const { data: plan } = await db.from("plans").select("id, active, is_public").eq("id", price.plan_id).maybeSingle();
  const p = plan as { active: boolean; is_public: boolean } | null;
  if (!p?.active || !p.is_public) throw new HttpError(404, "not_found", "That plan isn't available");
  if (!settings.active_gateways.includes(price.gateway)) throw new HttpError(404, "not_found", "That payment method isn't available");
  const gw = getGateway(price.gateway);
  if (!gw) throw new HttpError(503, "gateway_unconfigured", "Payments aren't configured yet");
  const { data: up } = await db.from("user_plans").select("plan_id, status").eq("user_id", user.id).maybeSingle();
  const cur = up as { plan_id: string; status: string } | null;
  if (cur?.plan_id === price.plan_id && cur.status === "active") throw new HttpError(409, "already_subscribed", "You're already on this plan");
  // A double click, a second tab or a retry reuses the open checkout, so there is only ever one payment to make.
  const since = new Date(Date.now() - CHECKOUT_REUSE_MS).toISOString();
  const { data: open } = await db
    .from("payments")
    .select("reference, raw, created_at")
    .eq("user_id", user.id)
    .eq("plan_price_id", price.id)
    .eq("status", "pending")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1);
  const reuse = ((open ?? []) as { reference: string; raw: { checkout_url?: string } | null }[])[0];
  if (reuse?.raw?.checkout_url) return { url: reuse.raw.checkout_url, reference: reuse.reference, reused: true };
  const callbackUrl = `${env.appUrl().replace(/\/$/, "")}/settings/billing/callback`;
  const { url, reference } = await gw.createCheckout({ user: { id: user.id, email: user.email }, planPrice: price, interval: price.interval, callbackUrl });
  await must(db.from("payments").insert({ user_id: user.id, gateway: price.gateway, reference, amount_minor: price.amount_minor, currency: price.currency, status: "pending", plan_price_id: price.id, raw: { checkout_url: url }, created_at: new Date().toISOString() }));
  return { url, reference, reused: false };
}

/** The callback page: verifies a reference with the gateway and applies it (safe to repeat). */
export async function confirmCheckout(userId: string, reference: string) {
  const db = createAdminClient();
  const { data } = await db.from("payments").select("*").eq("reference", reference).eq("user_id", userId).maybeSingle();
  const pay = data as { id: string; gateway: string; status: string; plan_price_id: string | null } | null;
  if (!pay) throw new HttpError(404, "not_found", "Payment not found");
  if (pay.status === "success") return { ok: true, already: true };
  const gw = getGateway(pay.gateway);
  if (!gw) throw new HttpError(503, "gateway_unconfigured", "Payments aren't configured");
  const v = await gw.verifyTransaction(reference);
  if (!v.ok) {
    await db.from("payments").update({ status: "failed", raw: (v.raw as object) ?? null }).eq("id", pay.id);
    return { ok: false, already: false };
  }
  const price = await findPrice(db, pay.gateway, { priceId: pay.plan_price_id ?? v.metadata.plan_price_id, planCode: typeof v.metadata.plan_code === "string" ? v.metadata.plan_code : null });
  if (!price) throw new HttpError(409, "unknown_price", "We couldn't match this payment to a plan. Contact support.");
  await recordCharge(db, pay.gateway, { reference, userId, price, amountMinor: v.amountMinor, currency: v.currency, customerCode: v.customerCode, subscriptionCode: v.subscriptionCode, nextPaymentDate: null, raw: v.raw });
  return { ok: true, already: false };
}

/** Cancels at period end: the plan stays until then. */
export async function cancelSubscription(userId: string) {
  const db = createAdminClient();
  const sub = await latestLiveSub(db, userId);
  if (!sub) throw new HttpError(404, "no_subscription", "You don't have an active subscription");
  if (sub.gateway_subscription_id) {
    const gw = getGateway(sub.gateway);
    if (!gw) throw new HttpError(503, "gateway_unconfigured", "Payments aren't configured");
    await gw.cancelSubscription(sub.gateway_subscription_id);
  }
  await must(db.from("subscriptions").update({ cancel_at_period_end: true }).eq("id", sub.id));
  await setUserPlan(db, userId, { status: "canceled", current_period_end: sub.current_period_end });
  return { ok: true, endsAt: sub.current_period_end };
}

/** A gateway-hosted page to update the card. */
export async function manageLink(userId: string) {
  const db = createAdminClient();
  const sub = await latestLiveSub(db, userId);
  if (!sub?.gateway_subscription_id) throw new HttpError(404, "no_subscription", "You don't have a subscription to manage");
  const gw = getGateway(sub.gateway);
  if (!gw?.manageUrl) throw new HttpError(404, "not_supported", "This payment method has no management page");
  return { url: await gw.manageUrl(sub.gateway_subscription_id) };
}
