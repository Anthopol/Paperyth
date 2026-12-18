import { json } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { loadProviderConfigs } from "@/lib/llm/config";
import { getSetting } from "@/lib/settings";

const FREE_STORAGE_BYTES = 1024 * 1024 * 1024; // Supabase free tier: 1 GB storage

/** Users, syntheses, AI usage vs free limits, estimated cost, storage, revenue. */
export const GET = withAdmin(async ({ db }) => {
  const now = Date.now();
  const day = new Date(now - 86_400_000).toISOString();
  const week = new Date(now - 7 * 86_400_000).toISOString();
  const today = new Date(new Date().toISOString().slice(0, 10)).toISOString();
  const [users, synAll, synDay, synWeek, usageWeek, usageToday, audio, configs, paymentsOn, payments] = await Promise.all([
    db.from("profiles").select("id", { count: "exact", head: true }),
    db.from("syntheses").select("id", { count: "exact", head: true }),
    db.from("collections").select("id", { count: "exact", head: true }).gte("created_at", day),
    db.from("collections").select("id", { count: "exact", head: true }).gte("created_at", week),
    db.from("llm_usage").select("user_id, created_at").gte("created_at", week).limit(50_000),
    db.from("llm_usage").select("provider, ok, est_cost_usd, tokens_in, tokens_out").gte("created_at", today).limit(50_000),
    db.from("audio_assets").select("size_bytes").not("storage_path", "is", null).limit(50_000),
    loadProviderConfigs(db),
    getSetting("payments_enabled"),
    db.from("payments").select("amount_minor, currency, status, created_at").gte("created_at", new Date(now - 30 * 86_400_000).toISOString()).limit(10_000),
  ]);
  const uw = (usageWeek.data ?? []) as { user_id: string | null; created_at: string }[];
  const activeDay = new Set(uw.filter((u) => u.user_id && u.created_at >= day).map((u) => u.user_id)).size;
  const activeWeek = new Set(uw.filter((u) => u.user_id).map((u) => u.user_id)).size;

  const per = new Map<string, { requests: number; failed: number; tokens: number; cost: number }>();
  for (const u of (usageToday.data ?? []) as { provider: string; ok: boolean; est_cost_usd: number | string; tokens_in: number; tokens_out: number }[]) {
    const p = per.get(u.provider) ?? { requests: 0, failed: 0, tokens: 0, cost: 0 };
    p.requests++;
    if (!u.ok) p.failed++;
    p.tokens += (u.tokens_in ?? 0) + (u.tokens_out ?? 0);
    p.cost += Number(u.est_cost_usd ?? 0);
    per.set(u.provider, p);
  }
  const limits = new Map<string, number | null>();
  for (const c of configs) limits.set(c.provider, (limits.get(c.provider) ?? 0) + (c.rpd ?? 0) || null);
  const providers = [...new Set([...per.keys(), ...configs.map((c) => c.provider)])].map((p) => ({ provider: p, ...(per.get(p) ?? { requests: 0, failed: 0, tokens: 0, cost: 0 }), rpd: limits.get(p) ?? null }));

  const storage = ((audio.data ?? []) as { size_bytes: number }[]).reduce((s, a) => s + (a.size_bytes ?? 0), 0);
  const revenue: Record<string, number> = {};
  for (const p of (payments.data ?? []) as { amount_minor: number; currency: string; status: string }[]) if (p.status === "success") revenue[p.currency] = (revenue[p.currency] ?? 0) + p.amount_minor;

  return json({
    users: { total: users.count ?? 0, activeDay, activeWeek },
    syntheses: { total: synAll.count ?? 0, day: synDay.count ?? 0, week: synWeek.count ?? 0 },
    ai: { providers, costToday: providers.reduce((s, p) => s + p.cost, 0) },
    storage: { usedBytes: storage, budgetBytes: FREE_STORAGE_BYTES },
    revenue: paymentsOn ? { last30Days: revenue } : null,
  });
});
