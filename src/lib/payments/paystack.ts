import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { BillingEvent, PaymentGateway } from "./types";

const API = "https://api.paystack.co";

type Fetch = typeof fetch;
type Obj = Record<string, unknown>;

const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : typeof v === "number" ? String(v) : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Paystack sends metadata as an object or, on some events, as a JSON string. */
function meta(v: unknown): Obj {
  if (typeof v === "string") {
    try {
      return obj(JSON.parse(v));
    } catch {
      return {};
    }
  }
  return obj(v);
}

const KNOWN = ["charge.success", "subscription.create", "subscription.not_renew", "subscription.disable", "invoice.payment_failed"] as const;

/** HMAC-SHA512 of the raw body with the secret key, hex: Paystack's x-paystack-signature. */
export function paystackSignature(rawBody: string, secret: string) {
  return createHmac("sha512", secret).update(rawBody, "utf8").digest("hex");
}

/** Normalises a Paystack webhook body. Paystack has no event id, so we derive a stable one per event. */
export function parsePaystackEvent(rawBody: string): BillingEvent {
  const body = obj(JSON.parse(rawBody));
  const rawType = str(body.event) ?? "unknown";
  const d = obj(body.data);
  const sub = obj(d.subscription);
  const customer = obj(d.customer);
  const plan = obj(d.plan);
  const subscriptionCode = str(d.subscription_code) ?? str(sub.subscription_code);
  const key = str(d.reference) ?? str(d.invoice_code) ?? subscriptionCode ?? str(d.id) ?? createHmac("sha256", "evt").update(rawBody).digest("hex").slice(0, 32);
  const type = (KNOWN as readonly string[]).includes(rawType) ? (rawType as BillingEvent["type"]) : "other";
  return {
    eventId: `${rawType}:${key}`,
    type,
    rawType,
    email: str(customer.email),
    customerCode: str(customer.customer_code),
    subscriptionCode,
    planCode: str(plan.plan_code) ?? str(obj(sub.plan).plan_code) ?? (typeof d.plan === "string" ? d.plan : null),
    reference: str(d.reference),
    amountMinor: num(d.amount),
    currency: str(d.currency),
    nextPaymentDate: str(d.next_payment_date) ?? str(sub.next_payment_date),
    metadata: meta(d.metadata),
  };
}

export function createPaystack(opts: { secret: string; fetch?: Fetch }): PaymentGateway {
  const f = opts.fetch ?? fetch;
  async function call(path: string, init: { method?: string; body?: unknown } = {}) {
    const res = await f(`${API}${path}`, {
      method: init.method ?? "GET",
      headers: { authorization: `Bearer ${opts.secret}`, "content-type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(15_000),
    });
    const body = obj(await res.json().catch(() => ({})));
    if (!res.ok || body.status === false) throw new Error(`Paystack ${path}: ${str(body.message) ?? res.status}`);
    return obj(body.data);
  }

  return {
    id: "paystack",

    async createCheckout({ user, planPrice, callbackUrl }) {
      const data = await call("/transaction/initialize", {
        method: "POST",
        body: {
          email: user.email,
          amount: planPrice.amount_minor,
          currency: planPrice.currency,
          ...(planPrice.gateway_plan_code ? { plan: planPrice.gateway_plan_code } : {}),
          callback_url: callbackUrl,
          metadata: { user_id: user.id, plan_price_id: planPrice.id },
        },
      });
      const url = str(data.authorization_url);
      const reference = str(data.reference);
      if (!url || !reference) throw new Error("Paystack did not return a checkout URL");
      return { url, reference };
    },

    async verifyTransaction(reference) {
      const d = await call(`/transaction/verify/${encodeURIComponent(reference)}`);
      return {
        ok: d.status === "success",
        amountMinor: num(d.amount),
        currency: str(d.currency),
        customerCode: str(obj(d.customer).customer_code),
        subscriptionCode: null,
        metadata: { ...meta(d.metadata), plan_code: str(obj(d.plan_object).plan_code) ?? (typeof d.plan === "string" ? d.plan : null), email: str(obj(d.customer).email) },
        raw: d,
      };
    },

    verifyWebhook(rawBody, headers) {
      const got = headers.get("x-paystack-signature") ?? "";
      const want = paystackSignature(rawBody, opts.secret);
      if (!/^[0-9a-f]+$/i.test(got) || got.length !== want.length) return false;
      return timingSafeEqual(Buffer.from(got, "hex"), Buffer.from(want, "hex"));
    },

    parseEvent: parsePaystackEvent,

    async cancelSubscription(code) {
      // Disabling needs the subscription's email token, which we read first.
      const sub = await call(`/subscription/${encodeURIComponent(code)}`);
      const token = str(sub.email_token);
      if (!token) throw new Error("Paystack subscription has no email token");
      await call("/subscription/disable", { method: "POST", body: { code, token } });
    },

    async manageUrl(code) {
      const d = await call(`/subscription/${encodeURIComponent(code)}/manage/link`);
      const link = str(d.link);
      if (!link) throw new Error("Paystack did not return a manage link");
      return link;
    },
  };
}
