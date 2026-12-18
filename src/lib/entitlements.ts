import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { LimitReachedError, FeatureDisabledError } from "@/lib/errors";
import { getSetting } from "@/lib/settings";
import { planExpired } from "@/lib/payments/lifecycle";

/**
 * Plans define entitlements; admins can override them per user.
 * Feature code checks entitlements with can()/limit()/consume() — never plan names.
 */
export type Entitlements = {
  syntheses_per_day: number;
  syntheses_per_month: number;
  max_length: "short" | "medium" | "long";
  podcast_mode: boolean;
  quiz_generations_per_day: number;
  uploads_per_month: number;
  cloud_audio_mb: number;
  public_pages: boolean;
  ai_requests_per_day: number;
  ai_tier: "free_only" | "paid_first";
};

export type FeatureKey = { [K in keyof Entitlements]: Entitlements[K] extends boolean ? K : never }[keyof Entitlements];
export type LimitKey = { [K in keyof Entitlements]: Entitlements[K] extends number ? K : never }[keyof Entitlements];
export type CounterKey = Extract<LimitKey, `${string}_per_${"day" | "month"}`>;

/** Used when a plan row is missing a key. Mirrors the seeded Free plan. */
export const FREE_DEFAULTS: Entitlements = {
  syntheses_per_day: 3,
  syntheses_per_month: 30,
  max_length: "long",
  podcast_mode: true,
  quiz_generations_per_day: 5,
  uploads_per_month: 10,
  cloud_audio_mb: 200,
  public_pages: true,
  ai_requests_per_day: 150,
  ai_tier: "free_only",
};

const LENGTH_ORDER = { short: 0, medium: 1, long: 2 } as const;

/** Plan entitlements merged with the user's overrides (overrides win). Unknown keys are ignored. */
export function mergeEntitlements(
  plan: Partial<Record<string, unknown>> | null | undefined,
  overrides: Partial<Record<string, unknown>> | null | undefined,
): Entitlements {
  const out: Entitlements = { ...FREE_DEFAULTS };
  for (const source of [plan ?? {}, overrides ?? {}]) {
    for (const [k, v] of Object.entries(source)) {
      if (!(k in out) || v === null || v === undefined) continue;
      const expected = typeof (FREE_DEFAULTS as Record<string, unknown>)[k];
      if (typeof v === expected) (out as Record<string, unknown>)[k] = v;
    }
  }
  return out;
}

export function lengthAllowed(ent: Entitlements, length: "short" | "medium" | "long") {
  return LENGTH_ORDER[length] <= LENGTH_ORDER[ent.max_length];
}

export function periodOf(key: CounterKey): "day" | "month" {
  return key.endsWith("_per_month") ? "month" : "day";
}

/** Start of the current period in UTC, as YYYY-MM-DD. */
export function periodStart(period: "day" | "month", now = new Date()): string {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = period === "day" ? now.getUTCDate() : 1;
  return new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
}

/** When the current period ends (the counter resets). */
export function periodResetsAt(period: "day" | "month", now = new Date()): Date {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  return period === "day"
    ? new Date(Date.UTC(y, m, now.getUTCDate() + 1))
    : new Date(Date.UTC(y, m + 1, 1));
}

export type UserRef = { id: string } | string;
const idOf = (u: UserRef) => (typeof u === "string" ? u : u.id);

export async function getEntitlements(user: UserRef): Promise<Entitlements> {
  const db = createAdminClient();
  const { data: up } = await db
    .from("user_plans")
    .select("plan_id, overrides, status, current_period_end")
    .eq("user_id", idOf(user))
    .maybeSingle();
  const row = up as { plan_id?: string; status?: string | null; current_period_end?: string | null } | null;
  let planId = row?.plan_id ?? "free";
  // A lapsed paid plan counts as Free right away, even before the sweep rewrites the row.
  if (row && planId !== "free" && row.status && row.status !== "active") {
    const grace = row.status === "past_due" ? await getSetting("grace_days") : 0;
    if (planExpired({ plan_id: planId, status: row.status, current_period_end: row.current_period_end ?? null }, grace)) planId = "free";
  }
  const { data: plan } = await db.from("plans").select("entitlements").eq("id", planId).maybeSingle();
  return mergeEntitlements(
    (plan as { entitlements?: Record<string, unknown> } | null)?.entitlements,
    (up as { overrides?: Record<string, unknown> } | null)?.overrides,
  );
}

export async function can(user: UserRef, feature: FeatureKey): Promise<boolean> {
  return Boolean((await getEntitlements(user))[feature]);
}

/** Numeric limit; a negative value means unlimited. */
export async function limit(user: UserRef, key: LimitKey): Promise<number> {
  return (await getEntitlements(user))[key];
}

export async function requireFeature(user: UserRef, feature: FeatureKey) {
  if (!(await can(user, feature))) throw new FeatureDisabledError(feature);
}

export type ConsumeResult = { ok: boolean; used: number; remaining: number; limit: number; resetsAt: Date };

/** Atomically uses `n` of the user's counter for the current period (via the consume_usage RPC). */
export async function consume(user: UserRef, key: CounterKey, n = 1, now = new Date()): Promise<ConsumeResult> {
  const max = await limit(user, key);
  const period = periodOf(key);
  const { data, error } = await createAdminClient().rpc("consume_usage", {
    p_user: idOf(user),
    p_key: key,
    p_period: period,
    p_period_start: periodStart(period, now),
    p_amount: n,
    p_limit: max,
  });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as { ok: boolean; used: number } | null;
  const used = row?.used ?? 0;
  return {
    ok: Boolean(row?.ok),
    used,
    limit: max,
    remaining: max < 0 ? Infinity : Math.max(0, max - used),
    resetsAt: periodResetsAt(period, now),
  };
}

/** consume() that throws LimitReachedError when the user is out. */
export async function consumeOrThrow(user: UserRef, key: CounterKey, n = 1): Promise<ConsumeResult> {
  const r = await consume(user, key, n);
  if (!r.ok) throw new LimitReachedError(key, r.resetsAt, r.limit);
  return r;
}

/** Current usage without consuming. */
export async function usageNow(user: UserRef, key: CounterKey, now = new Date()) {
  const period = periodOf(key);
  const { data } = await createAdminClient()
    .from("usage_counters")
    .select("used")
    .eq("user_id", idOf(user))
    .eq("key", key)
    .eq("period", period)
    .eq("period_start", periodStart(period, now))
    .maybeSingle();
  return (data as { used: number } | null)?.used ?? 0;
}
