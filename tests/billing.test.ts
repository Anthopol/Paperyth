import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { setEmailSender } from "@/lib/email/send";
import type { EmailMessage } from "@/lib/email/types";
import { clearSettingsCache } from "@/lib/settings";
import { setGateway } from "@/lib/payments";
import { createPaystack, paystackSignature, parsePaystackEvent } from "@/lib/payments/paystack";
import { planExpired } from "@/lib/payments/lifecycle";
import { sweep } from "@/lib/payments/service";
import { getEntitlements } from "@/lib/entitlements";
import * as billing from "@/app/api/billing/route";
import * as plansRoute from "@/app/api/billing/plans/route";
import * as checkout from "@/app/api/billing/checkout/route";
import * as verify from "@/app/api/billing/verify/route";
import * as cancel from "@/app/api/billing/cancel/route";
import * as portal from "@/app/api/billing/portal/route";
import * as webhook from "@/app/api/billing/webhook/[gateway]/route";
import * as sweepRoute from "@/app/api/billing/sweep/route";
import { resetDb, signIn } from "./helpers/state";
import { call } from "./helpers/request";
import type { FakeSupabase } from "./helpers/fake-supabase";

const BOB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PRICE = "44444444-4444-4444-8444-444444444444";
const SECRET = "sk_test_paperyth_fixture";
const SUB_CODE = "SUB_vsyqdmlzble3uii";
const U = "http://localhost:3000/api/billing";
const DAY = 86_400_000;

const raw = (name: string) => readFileSync(path.join(__dirname, "fixtures", "paystack", `${name}.json`), "utf8");

let db: FakeSupabase;
let mail: EmailMessage[];
let requests: { url: string; method: string; body: unknown }[];

/** Paystack API double that answers from saved test-mode fixtures. */
const fakeFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  requests.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null });
  const route: [RegExp, string][] = [
    [/\/transaction\/initialize$/, "transaction-initialize"],
    [/\/transaction\/verify\//, "transaction-verify"],
    [/\/subscription\/disable$/, "subscription-disable-api"],
    [/\/manage\/link$/, "manage-link"],
    [/\/subscription\/SUB_/, "subscription-fetch"],
  ];
  const hit = route.find(([re]) => re.test(url));
  if (!hit) return new Response(JSON.stringify({ status: false, message: "not found" }), { status: 404 });
  return new Response(raw(hit[1]), { status: 200, headers: { "content-type": "application/json" } });
};

function enablePayments(on = true) {
  db.table("app_settings").push({ key: "payments_enabled", value: on });
  clearSettingsCache();
}

async function sendWebhook(name: string, opts: { secret?: string; gateway?: string; body?: string } = {}) {
  const body = opts.body ?? raw(name);
  const sig = paystackSignature(body, opts.secret ?? SECRET);
  return call(webhook.POST, "POST", `${U}/webhook/${opts.gateway ?? "paystack"}`, body, { gateway: opts.gateway ?? "paystack" }, { "x-paystack-signature": sig });
}

const plan = () => db.table("user_plans").find((r) => r.user_id === BOB)!;

beforeEach(() => {
  clearSettingsCache();
  mail = [];
  requests = [];
  setEmailSender({ id: "test", send: async (m) => void mail.push(m) });
  setGateway("paystack", createPaystack({ secret: SECRET, fetch: fakeFetch }));
  db = resetDb({
    profiles: [{ id: BOB, email: "bob@example.com", display_name: "Bob", role: "user", suspended: false }],
    plans: [
      { id: "free", name: "Free", entitlements: { syntheses_per_day: 3 }, sort: 0, active: true, is_public: true },
      { id: "pro", name: "Pro", entitlements: { syntheses_per_day: 20 }, sort: 1, active: true, is_public: true },
    ],
    plan_prices: [{ id: PRICE, plan_id: "pro", gateway: "paystack", currency: "NGN", interval: "month", amount_minor: 500000, gateway_plan_code: "PLN_gx2wn530m0i3w3m", active: true }],
    user_plans: [{ user_id: BOB, plan_id: "free", status: "active", current_period_end: null, overrides: {} }],
  });
  db.uniques.billing_events = [["gateway", "event_id"]];
  db.uniques.payments = [["reference"]];
});

afterEach(() => {
  setGateway("paystack", undefined);
  setEmailSender(null);
});

describe("payments switched off (default)", () => {
  it("checkout, plans and the billing page return 404", async () => {
    signIn(BOB, { email: "bob@example.com" });
    expect((await call(checkout.POST, "POST", `${U}/checkout`, { priceId: PRICE })).status).toBe(404);
    expect((await call(plansRoute.GET, "GET", `${U}/plans`)).status).toBe(404);
    expect((await call(billing.GET, "GET", U)).status).toBe(404);
    expect(requests).toHaveLength(0);
    expect(db.table("payments")).toHaveLength(0);
  });

  it("webhooks for existing subscriptions are still applied", async () => {
    const r = await sendWebhook("charge-success");
    expect(r.status).toBe(200);
    expect(plan().plan_id).toBe("pro");
  });
});

describe("webhook security and idempotency", () => {
  it("rejects a bad signature and stores nothing", async () => {
    const r = await sendWebhook("charge-success", { secret: "sk_test_wrong" });
    expect(r.status).toBe(401);
    expect(db.table("billing_events")).toHaveLength(0);
    expect(plan().plan_id).toBe("free");
  });

  it("rejects a tampered body even with the original signature", async () => {
    const body = raw("charge-success");
    const sig = paystackSignature(body, SECRET);
    const tampered = body.replace("500000", "1");
    const r = await call(webhook.POST, "POST", `${U}/webhook/paystack`, tampered, { gateway: "paystack" }, { "x-paystack-signature": sig });
    expect(r.status).toBe(401);
  });

  it("rejects a missing signature header", async () => {
    const r = await call(webhook.POST, "POST", `${U}/webhook/paystack`, raw("charge-success"), { gateway: "paystack" });
    expect(r.status).toBe(401);
  });

  it("returns 404 for an unknown or unconfigured gateway", async () => {
    expect((await sendWebhook("charge-success", { gateway: "stripe" })).status).toBe(404);
    setGateway("paystack", null);
    expect((await sendWebhook("charge-success")).status).toBe(404);
  });

  it("charge.success upgrades the plan, records the payment and sends a receipt", async () => {
    const r = await sendWebhook("charge-success");
    expect(r.status).toBe(200);
    expect(plan()).toMatchObject({ plan_id: "pro", status: "active" });
    expect(new Date(String(plan().current_period_end)).getTime()).toBeGreaterThan(Date.now() + 25 * DAY);
    expect(db.table("payments")).toEqual([expect.objectContaining({ reference: "ref_qTPfU81ZCq", status: "success", amount_minor: 500000, user_id: BOB, plan_price_id: PRICE })]);
    expect(db.table("subscriptions")).toEqual([expect.objectContaining({ user_id: BOB, status: "active", gateway_customer_id: "CUS_qo38as2hpsgk2r0" })]);
    expect(db.table("billing_events")[0]).toMatchObject({ gateway: "paystack", event_id: "charge.success:ref_qTPfU81ZCq", status: "processed" });
    expect(mail).toHaveLength(1);
    expect(mail[0].subject).toContain("Receipt");
    expect((await getEntitlements(BOB)).syntheses_per_day).toBe(20);
  });

  it("ignores a duplicate event", async () => {
    await sendWebhook("charge-success");
    const again = await sendWebhook("charge-success");
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ duplicate: true });
    expect(db.table("billing_events")).toHaveLength(1);
    expect(db.table("payments")).toHaveLength(1);
    expect(mail).toHaveLength(1);
  });

  it("a renewal with no metadata is matched by customer code", async () => {
    await sendWebhook("charge-success");
    await sendWebhook("subscription-create");
    const r = await sendWebhook("charge-renewal");
    expect(r.body).toMatchObject({ status: "processed" });
    expect(db.table("payments")).toHaveLength(2);
    expect(db.table("subscriptions")).toHaveLength(1);
  });

  it("an event for an unknown customer is stored as ignored", async () => {
    const body = raw("charge-success").replaceAll("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "cccccccc-cccc-4ccc-8ccc-cccccccccccc").replace("bob@example.com", "nobody@example.com");
    const r = await sendWebhook("", { body });
    expect(r.status).toBe(200);
    expect(db.table("billing_events")[0]).toMatchObject({ status: "ignored", error: "unknown customer" });
    expect(plan().plan_id).toBe("free");
  });
});

describe("subscription lifecycle", () => {
  async function subscribed() {
    await sendWebhook("charge-success");
    await sendWebhook("subscription-create");
  }

  it("subscription.create links the gateway subscription to the user's row", async () => {
    await subscribed();
    expect(db.table("subscriptions")).toHaveLength(1);
    expect(db.table("subscriptions")[0]).toMatchObject({ gateway_subscription_id: SUB_CODE, status: "active", current_period_end: "2027-01-18T00:00:00.000Z" });
    expect(plan().current_period_end).toBe("2027-01-18T00:00:00.000Z");
  });

  it("failed renewal → past_due (plan kept during grace) → Free after grace", async () => {
    await subscribed();
    await sendWebhook("invoice-payment-failed");
    expect(db.table("subscriptions")[0]).toMatchObject({ status: "past_due" });
    expect(plan()).toMatchObject({ plan_id: "pro", status: "past_due" });
    expect(db.table("notifications").some((n) => String(n.body).includes("renewal payment failed"))).toBe(true);

    const periodEnd = new Date("2027-01-18T00:00:00.000Z").getTime();
    expect(await sweep(new Date(periodEnd + 2 * DAY))).toMatchObject({ downgraded: 0 });
    expect(plan().plan_id).toBe("pro");
    expect(await sweep(new Date(periodEnd + 3 * DAY + 1000))).toMatchObject({ downgraded: 1 });
    expect(plan()).toMatchObject({ plan_id: "free", status: "active", current_period_end: null });
    expect(db.table("subscriptions")[0].status).toBe("canceled");
  });

  it("entitlements fall back to Free as soon as the grace period ends, before the sweep runs", async () => {
    await subscribed();
    await sendWebhook("invoice-payment-failed");
    plan().current_period_end = new Date(Date.now() - 1 * DAY).toISOString();
    expect((await getEntitlements(BOB)).syntheses_per_day).toBe(20);
    plan().current_period_end = new Date(Date.now() - 4 * DAY).toISOString();
    expect((await getEntitlements(BOB)).syntheses_per_day).toBe(3);
  });

  it("a successful retry after past_due restores active", async () => {
    await subscribed();
    await sendWebhook("invoice-payment-failed");
    await sendWebhook("charge-renewal");
    expect(plan()).toMatchObject({ plan_id: "pro", status: "active" });
    expect(db.table("subscriptions")[0]).toMatchObject({ status: "active", past_due_since: null });
  });

  it("not_renew keeps the plan until the period ends, then Free", async () => {
    await subscribed();
    await sendWebhook("subscription-not-renew");
    expect(db.table("subscriptions")[0]).toMatchObject({ cancel_at_period_end: true, status: "active" });
    expect(plan()).toMatchObject({ plan_id: "pro", status: "canceled" });
    expect(await sweep(new Date("2027-01-17T00:00:00.000Z"))).toMatchObject({ downgraded: 0 });
    expect(await sweep(new Date("2027-01-18T00:00:01.000Z"))).toMatchObject({ downgraded: 1 });
    expect(plan().plan_id).toBe("free");
  });

  it("the lifecycle rule", () => {
    const now = new Date("2027-01-10T00:00:00Z");
    expect(planExpired({ plan_id: "free", status: "past_due", current_period_end: "2020-01-01" }, 3, now)).toBe(false);
    expect(planExpired({ plan_id: "pro", status: "active", current_period_end: "2020-01-01" }, 3, now)).toBe(false);
    expect(planExpired({ plan_id: "pro", status: "canceled", current_period_end: "2027-01-11T00:00:00Z" }, 3, now)).toBe(false);
    expect(planExpired({ plan_id: "pro", status: "canceled", current_period_end: "2027-01-09T00:00:00Z" }, 3, now)).toBe(true);
    expect(planExpired({ plan_id: "pro", status: "past_due", current_period_end: "2027-01-08T00:00:00Z" }, 3, now)).toBe(false);
    expect(planExpired({ plan_id: "pro", status: "past_due", current_period_end: "2027-01-06T00:00:00Z" }, 3, now)).toBe(true);
  });
});

describe("user billing routes (payments on)", () => {
  beforeEach(() => {
    enablePayments();
    signIn(BOB, { email: "bob@example.com" });
  });

  it("lists public plans with prices", async () => {
    const r = await call(plansRoute.GET, "GET", `${U}/plans`);
    expect(r.status).toBe(200);
    const plans = (r.body as { plans: { id: string; prices: unknown[] }[] }).plans;
    expect(plans.map((p) => p.id)).toEqual(["free", "pro"]);
    expect(plans[1].prices).toHaveLength(1);
  });

  it("checkout initialises a Paystack transaction with the plan code and records a pending payment", async () => {
    const r = await call(checkout.POST, "POST", `${U}/checkout`, { priceId: PRICE });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ url: "https://checkout.paystack.com/0peioxfhpn", reference: "ref_qTPfU81ZCq" });
    expect(requests[0]).toMatchObject({ method: "POST", body: { email: "bob@example.com", amount: 500000, plan: "PLN_gx2wn530m0i3w3m", metadata: { user_id: BOB, plan_price_id: PRICE } } });
    expect(String((requests[0].body as { callback_url: string }).callback_url)).toMatch(/\/settings\/billing\/callback$/);
    expect(db.table("payments")[0]).toMatchObject({ status: "pending", user_id: BOB });
  });

  it("checkout validates the body and refuses inactive prices", async () => {
    expect((await call(checkout.POST, "POST", `${U}/checkout`, { priceId: "nope" })).status).toBe(400);
    db.table("plan_prices")[0].active = false;
    expect((await call(checkout.POST, "POST", `${U}/checkout`, { priceId: PRICE })).status).toBe(404);
  });

  it("checkout refuses a gateway that isn't active", async () => {
    db.table("app_settings").push({ key: "active_gateways", value: [] });
    clearSettingsCache();
    expect((await call(checkout.POST, "POST", `${U}/checkout`, { priceId: PRICE })).status).toBe(404);
  });

  it("the callback verifies the payment and upgrades; repeating it is harmless", async () => {
    await call(checkout.POST, "POST", `${U}/checkout`, { priceId: PRICE });
    const r = await call(verify.POST, "POST", `${U}/verify`, { reference: "ref_qTPfU81ZCq" });
    expect(r.body).toMatchObject({ ok: true, already: false });
    expect(plan().plan_id).toBe("pro");
    const again = await call(verify.POST, "POST", `${U}/verify`, { reference: "ref_qTPfU81ZCq" });
    expect(again.body).toMatchObject({ ok: true, already: true });
    // The webhook arriving afterwards changes nothing.
    await sendWebhook("charge-success");
    expect(db.table("payments")).toHaveLength(1);
    expect(mail).toHaveLength(1);
  });

  it("can't verify someone else's payment", async () => {
    db.table("payments").push({ id: "p1", user_id: "someone-else", gateway: "paystack", reference: "ref_other", status: "pending", plan_price_id: PRICE });
    expect((await call(verify.POST, "POST", `${U}/verify`, { reference: "ref_other" })).status).toBe(404);
  });

  it("the billing summary shows plan, subscription and payments", async () => {
    await sendWebhook("charge-success");
    await sendWebhook("subscription-create");
    const r = await call(billing.GET, "GET", U);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ plan: { id: "pro" }, status: "active", subscription: { manageable: true }, payments: [expect.objectContaining({ reference: "ref_qTPfU81ZCq" })] });
    expect(JSON.stringify(r.body)).not.toContain(SUB_CODE);
  });

  it("cancel disables at Paystack and keeps the plan until period end", async () => {
    await sendWebhook("charge-success");
    await sendWebhook("subscription-create");
    const r = await call(cancel.POST, "POST", `${U}/cancel`);
    expect(r.status).toBe(200);
    expect(requests.map((q) => q.url)).toEqual([expect.stringMatching(/\/subscription\/SUB_vsyqdmlzble3uii$/), expect.stringMatching(/\/subscription\/disable$/)]);
    expect(requests[1].body).toEqual({ code: SUB_CODE, token: "d7gofp6yppn3qz7" });
    expect(db.table("subscriptions")[0]).toMatchObject({ cancel_at_period_end: true });
    expect(plan()).toMatchObject({ plan_id: "pro", status: "canceled" });
  });

  it("cancel without a subscription is a 404; portal returns the manage link", async () => {
    expect((await call(cancel.POST, "POST", `${U}/cancel`)).status).toBe(404);
    await sendWebhook("charge-success");
    await sendWebhook("subscription-create");
    const r = await call(portal.POST, "POST", `${U}/portal`);
    expect(r.body).toMatchObject({ url: expect.stringContaining("paystack.com/manage") });
  });
});

describe("sweep route and parsing", () => {
  it("needs the keep-alive secret", async () => {
    expect((await call(sweepRoute.POST, "POST", `${U}/sweep`)).status).toBe(404);
  });

  it("derives stable event ids", () => {
    expect(parsePaystackEvent(raw("charge-success")).eventId).toBe("charge.success:ref_qTPfU81ZCq");
    expect(parsePaystackEvent(raw("invoice-payment-failed"))).toMatchObject({ eventId: "invoice.payment_failed:INV_thy2vbs9mvjlbj7", subscriptionCode: SUB_CODE });
    expect(parsePaystackEvent(raw("subscription-create"))).toMatchObject({ planCode: "PLN_gx2wn530m0i3w3m", nextPaymentDate: "2027-01-18T00:00:00.000Z" });
    expect(parsePaystackEvent(raw("charge-renewal")).metadata).toEqual({});
  });
});

describe("no double payments", () => {
  beforeEach(() => {
    enablePayments();
    signIn(BOB, { email: "bob@example.com" });
  });

  it("a second Subscribe click (or another tab) reuses the open checkout", async () => {
    const a = await call(checkout.POST, "POST", `${U}/checkout`, { priceId: PRICE });
    const b = await call(checkout.POST, "POST", `${U}/checkout`, { priceId: PRICE });
    expect((b.body as { url: string }).url).toBe((a.body as { url: string }).url);
    expect((b.body as { reference: string }).reference).toBe((a.body as { reference: string }).reference);
    expect(requests.filter((q) => q.url.endsWith("/transaction/initialize"))).toHaveLength(1);
    expect(db.table("payments")).toHaveLength(1);
  });

  it("an old unpaid checkout isn't reused", async () => {
    db.table("payments").push({ user_id: BOB, gateway: "paystack", reference: "ref_old", status: "pending", plan_price_id: PRICE, raw: { checkout_url: "https://old" }, created_at: new Date(Date.now() - 2 * 60 * 60_000).toISOString() });
    const r = await call(checkout.POST, "POST", `${U}/checkout`, { priceId: PRICE });
    expect((r.body as { url: string }).url).not.toBe("https://old");
  });

  it("a plan change stops the old subscription at Paystack so the card isn't charged twice", async () => {
    db.table("subscriptions").push({ id: "old-sub", user_id: BOB, gateway: "paystack", status: "active", gateway_subscription_id: "SUB_oldplan", gateway_customer_id: "CUS_xnxdt6s1zg1f4nx", plan_price_id: PRICE, cancel_at_period_end: false, created_at: new Date(Date.now() - 40 * DAY).toISOString() });
    await sendWebhook("charge-success");
    await sendWebhook("subscription-create");
    const old = db.table("subscriptions").find((s) => s.id === "old-sub")!;
    expect(old).toMatchObject({ status: "canceled", cancel_at_period_end: true });
    expect(requests.map((q) => q.url)).toEqual(expect.arrayContaining([expect.stringMatching(/\/subscription\/SUB_oldplan$/), expect.stringMatching(/\/subscription\/disable$/)]));
    const live = db.table("subscriptions").filter((s) => s.status === "active");
    expect(live.map((s) => s.gateway_subscription_id)).toEqual([SUB_CODE]);
  });
});
