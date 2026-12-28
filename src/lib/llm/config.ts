import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import type { AiTier, ProviderConfig } from "./types";

type Row = {
  id: string;
  provider: string;
  model: string | null;
  tasks: string[] | null;
  priority: number;
  enabled: boolean;
  is_paid: boolean;
  rpm: number | null;
  rpd: number | null;
  tpm: number | null;
  cost_in_per_m: number | string | null;
  cost_out_per_m: number | string | null;
  tiers: string[] | null;
};

const list = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/** Env defaults for a provider whose row has no model (model IDs are never hard-coded). */
export function envModels(provider: string): string[] {
  switch (provider) {
    // Each may be a comma-separated list, tried in order.
    case "groq":
      return list(env.groqModel());
    case "gemini":
      return list(env.geminiModel());
    case "openrouter":
      return env.openrouterModels();
    case "anthropic":
      return env.anthropicModel() ? [env.anthropicModel()!] : [];
    case "openai":
      return env.openaiModel() ? [env.openaiModel()!] : [];
    default:
      return [];
  }
}

/** Free providers used when the ai_providers table is empty or unreachable. */
export const ENV_DEFAULT_ROWS: Omit<Row, "id">[] = [
  { provider: "groq", model: null, tasks: [], priority: 10, enabled: true, is_paid: false, rpm: 30, rpd: 1000, tpm: 6000, cost_in_per_m: 0, cost_out_per_m: 0, tiers: ["free_only", "paid_first"] },
  { provider: "gemini", model: null, tasks: [], priority: 20, enabled: true, is_paid: false, rpm: 10, rpd: 20, tpm: 250000, cost_in_per_m: 0, cost_out_per_m: 0, tiers: ["free_only", "paid_first"] },
  { provider: "openrouter", model: null, tasks: [], priority: 30, enabled: true, is_paid: false, rpm: 20, rpd: 50, tpm: null, cost_in_per_m: 0, cost_out_per_m: 0, tiers: ["free_only", "paid_first"] },
];

/** Expands rows into one config per model (a row with model=null takes the env list). */
export function rowsToConfigs(rows: Row[]): ProviderConfig[] {
  const out: ProviderConfig[] = [];
  for (const r of rows) {
    const models = r.model ? [r.model] : envModels(r.provider);
    models.forEach((model, i) =>
      out.push({
        id: models.length > 1 ? `${r.id}#${i}` : r.id,
        provider: r.provider,
        model,
        tasks: r.tasks ?? [],
        priority: r.priority + i * 0.01,
        enabled: r.enabled,
        isPaid: r.is_paid,
        rpm: r.rpm,
        rpd: r.rpd,
        tpm: r.tpm,
        costInPerM: Number(r.cost_in_per_m ?? 0),
        costOutPerM: Number(r.cost_out_per_m ?? 0),
        tiers: (r.tiers ?? ["free_only", "paid_first"]) as AiTier[],
      }),
    );
  }
  return out;
}

let cache: { at: number; value: ProviderConfig[] } | null = null;
export function clearProviderCache() {
  cache = null;
}

export async function loadProviderConfigs(db: SupabaseClient): Promise<ProviderConfig[]> {
  if (cache && Date.now() - cache.at < 60_000) return cache.value;
  let rows: Row[] = [];
  try {
    const { data } = await db.from("ai_providers").select("*").order("priority");
    rows = (data ?? []) as Row[];
  } catch {
    rows = [];
  }
  if (!rows.length) rows = ENV_DEFAULT_ROWS.map((r) => ({ ...r, id: `env-${r.provider}` }));
  const value = rowsToConfigs(rows);
  cache = { at: Date.now(), value };
  return value;
}
