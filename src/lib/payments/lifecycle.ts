/**
 * Subscription lifecycle rules (pure, shared by entitlements and the sweep).
 *
 * active ──payment fails──▶ past_due ──grace days pass──▶ Free
 *   │                          └──payment succeeds──▶ active
 *   └──cancel──▶ canceled (keeps the plan) ──period ends──▶ Free
 */
export type UserPlanState = {
  plan_id: string;
  status: string | null;
  current_period_end: string | null;
};

const DAY = 86_400_000;

/** True when a paid plan has lapsed and the user should be treated as Free. */
export function planExpired(up: UserPlanState, graceDays: number, now = new Date()): boolean {
  if (up.plan_id === "free" || !up.status || up.status === "active") return false;
  const end = up.current_period_end ? new Date(up.current_period_end).getTime() : null;
  if (end === null || Number.isNaN(end)) return up.status === "canceled";
  if (up.status === "canceled") return end <= now.getTime();
  if (up.status === "past_due") return end + Math.max(0, graceDays) * DAY <= now.getTime();
  return false;
}

export function addInterval(from: Date, interval: string): Date {
  const d = new Date(from);
  if (interval === "year") d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}

export function formatMoney(amountMinor: number | null, currency: string | null) {
  if (amountMinor === null) return "—";
  const major = amountMinor / 100;
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency: currency ?? "NGN" }).format(major);
  } catch {
    return `${major.toLocaleString()} ${currency ?? ""}`.trim();
  }
}
