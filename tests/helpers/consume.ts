import type { FakeSupabase } from "./fake-supabase";
import { FREE_DEFAULTS } from "@/lib/entitlements";

/** Installs an atomic consume_usage RPC + a Free plan for the user. */
export function installEntitlements(db: FakeSupabase, userId = "user-1", overrides: Record<string, unknown> = {}) {
  if (!db.table("plans").length) db.table("plans").push({ id: "free", entitlements: FREE_DEFAULTS });
  db.table("user_plans").push({ user_id: userId, plan_id: "free", overrides });
  db.rpcs.consume_usage = (a) => {
    const t = db.table("usage_counters");
    let row = t.find((r) => r.user_id === a.p_user && r.key === a.p_key && r.period_start === a.p_period_start);
    if (!row) t.push((row = { user_id: a.p_user, key: a.p_key, period: a.p_period, period_start: a.p_period_start, used: 0 }));
    const lim = a.p_limit as number;
    if (lim >= 0 && (row.used as number) + (a.p_amount as number) > lim) return [{ ok: false, used: row.used }];
    row.used = (row.used as number) + (a.p_amount as number);
    return [{ ok: true, used: row.used }];
  };
}

export const NOTE = {
  main_argument: "Museums hold looted objects.",
  context: "Colonial collecting.",
  method: "Archival research.",
  findings: ["Finding one", "Finding two"],
  key_terms: [{ term: "restitution", meaning: "return of objects" }],
  position_in_debate: "For return.",
  limitations: "One archive.",
  why_it_matters: "Shapes policy.",
  basis: "full_text",
};
