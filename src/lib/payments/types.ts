export type BillingInterval = "month" | "year";

export type PlanPrice = {
  id: string;
  plan_id: string;
  gateway: string;
  currency: string;
  interval: BillingInterval;
  amount_minor: number;
  gateway_plan_code: string | null;
};

/** Normalised webhook event. */
export type BillingEvent = {
  eventId: string;
  type:
    | "charge.success"
    | "subscription.create"
    | "subscription.not_renew"
    | "subscription.disable"
    | "invoice.payment_failed"
    | "other";
  rawType: string;
  email: string | null;
  customerCode: string | null;
  subscriptionCode: string | null;
  planCode: string | null;
  reference: string | null;
  amountMinor: number | null;
  currency: string | null;
  nextPaymentDate: string | null;
  metadata: Record<string, unknown>;
};

/** Payment gateway adapter (Paystack now; Stripe, Flutterwave… later). */
export interface PaymentGateway {
  id: string;
  createCheckout(input: {
    user: { id: string; email: string };
    planPrice: PlanPrice;
    interval: BillingInterval;
    callbackUrl: string;
  }): Promise<{ url: string; reference: string }>;
  verifyTransaction(reference: string): Promise<{
    ok: boolean;
    amountMinor: number | null;
    currency: string | null;
    customerCode: string | null;
    subscriptionCode: string | null;
    metadata: Record<string, unknown>;
    raw: unknown;
  }>;
  verifyWebhook(rawBody: string, headers: Headers): boolean;
  parseEvent(rawBody: string): BillingEvent;
  cancelSubscription(subId: string): Promise<void>;
  manageUrl?(subId: string): Promise<string>;
}
