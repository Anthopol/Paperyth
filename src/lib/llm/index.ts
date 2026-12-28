import "server-only";
import type { ZodType, z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { HttpError, QuotaExhaustedError } from "@/lib/errors";
import { createRouter, type CallOptions } from "./router";
import type { AiTier, LLMProvider, ProviderConfig } from "./types";
import { groqProvider } from "./providers/groq";
import { geminiProvider } from "./providers/gemini";
import { openRouterProvider } from "./providers/openrouter";
import { loadProviderConfigs } from "./config";
import { dbUsageStats, logUsage } from "./usage";

/**
 * Adapter registry. Adding a provider (including a paid one later) = one adapter
 * file + an entry here + a key in env + a row enabled in the admin panel.
 */
export function adapterFor(cfg: ProviderConfig): LLMProvider | null {
  const cost = { in: cfg.costInPerM, out: cfg.costOutPerM };
  switch (cfg.provider) {
    case "groq": {
      const k = env.groqKey();
      return k ? groqProvider(k, cost) : null;
    }
    case "gemini": {
      const k = env.geminiKey();
      return k ? geminiProvider(k, cost) : null;
    }
    case "openrouter": {
      const k = env.openrouterKey();
      return k ? openRouterProvider(k, cost) : null;
    }
    default:
      return null;
  }
}

export const router = createRouter({
  loadConfigs: () => loadProviderConfigs(createAdminClient()),
  adapterFor,
  stats: (provider, model) => dbUsageStats(createAdminClient(), provider, model),
  log: (entry) => logUsage(createAdminClient(), entry),
});

/**
 * Calls the router and turns a non-ok outcome into an error the API layer maps
 * to JSON: quota_exhausted → 429 with retryAfter (the pipeline pauses), other
 * failures → 502 so the step fails cleanly.
 */
export async function llm<S extends ZodType>(
  opts: CallOptions<S> & { schema: S; aiTier: AiTier; userId: string },
): Promise<{ data: z.infer<S>; model: string; provider: string }>;
export async function llm(
  opts: CallOptions<undefined> & { aiTier: AiTier; userId: string },
): Promise<{ data: string; model: string; provider: string }>;
export async function llm(opts: CallOptions<ZodType | undefined> & { aiTier: AiTier; userId: string }) {
  const r = await router.callLLM(opts);
  if (r.status === "ok") return { data: r.data, model: r.model, provider: r.provider };
  if (r.status === "quota_exhausted") throw new QuotaExhaustedError(r.retryAfter);
  console.error("[llm] failed", opts.task, r.errors);
  throw new HttpError(502, "ai_failed", "The AI step failed. Try again.", { reason: r.error.slice(0, 300) });
}
