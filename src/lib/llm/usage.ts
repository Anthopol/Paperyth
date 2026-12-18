import type { SupabaseClient } from "@supabase/supabase-js";
import type { UsageEntry, UsageStats } from "./router";

/** Requests and tokens used by a provider in the last minute and today (UTC), from llm_usage. */
export async function dbUsageStats(db: SupabaseClient, provider: string): Promise<UsageStats> {
  const now = new Date();
  const minuteAgo = new Date(now.getTime() - 60_000).toISOString();
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  const [day, minute] = await Promise.all([
    db.from("llm_usage").select("id", { count: "exact", head: true }).eq("provider", provider).gte("created_at", dayStart),
    db.from("llm_usage").select("tokens_in, tokens_out").eq("provider", provider).gte("created_at", minuteAgo),
  ]);
  const rows = (minute.data ?? []) as { tokens_in: number; tokens_out: number }[];
  return {
    dayRequests: day.count ?? 0,
    minuteRequests: rows.length,
    minuteTokens: rows.reduce((n, r) => n + (r.tokens_in ?? 0) + (r.tokens_out ?? 0), 0),
  };
}

export async function logUsage(db: SupabaseClient, e: UsageEntry) {
  const { error } = await db.from("llm_usage").insert({
    user_id: e.userId,
    provider: e.provider,
    model: e.model,
    task: e.task,
    tokens_in: e.tokensIn,
    tokens_out: e.tokensOut,
    est_cost_usd: e.estCostUsd,
    ok: e.ok,
    error: e.error ?? null,
  });
  if (error) console.error("[llm_usage] log failed", error.message);
}
