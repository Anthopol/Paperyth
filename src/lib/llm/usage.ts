import type { SupabaseClient } from "@supabase/supabase-js";
import type { UsageEntry, UsageStats } from "./router";

/**
 * Requests and tokens used in the last minute and today (UTC), from llm_usage.
 * With a model, counts only that model (Gemini and Groq limits are per model);
 * without one, the whole provider (OpenRouter's free daily cap is per account).
 * The daily count only includes answered requests: a "busy" or failed attempt
 * must not use up the day's allowance.
 */
export async function dbUsageStats(db: SupabaseClient, provider: string, model?: string): Promise<UsageStats> {
  const now = new Date();
  const minuteAgo = new Date(now.getTime() - 60_000).toISOString();
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  let dayQ = db.from("llm_usage").select("id", { count: "exact", head: true }).eq("provider", provider).eq("ok", true).gte("created_at", dayStart);
  let minuteQ = db.from("llm_usage").select("tokens_in, tokens_out").eq("provider", provider).gte("created_at", minuteAgo);
  if (model) {
    dayQ = dayQ.eq("model", model);
    minuteQ = minuteQ.eq("model", model);
  }
  const [day, minute] = await Promise.all([dayQ, minuteQ]);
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
