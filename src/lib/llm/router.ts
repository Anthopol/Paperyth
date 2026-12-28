import type { ZodType, z } from "zod";
import type { AiTier, ChatMessage, LLMProvider, LLMTask, ProviderConfig } from "./types";
import { ProviderError } from "./types";
import { parseWithSchema } from "./json";

/**
 * The LLM router. Every LLM call in the app goes through callLLM().
 *
 * - Picks providers per task (preference list below, admin rows can override).
 * - Skips providers over their rpm/rpd/tpm limits (from llm_usage) or cooling down after a 429.
 * - Falls back to the next provider on 429/5xx/timeout.
 * - free_only users never reach a paid provider; paid_first users try paid ones first.
 * - Logs every attempt to llm_usage with an estimated cost.
 * - Structured output: JSON + zod, with one repair retry.
 */

export const TASK_PREFERENCE: Record<LLMTask, string[]> = {
  plan: ["groq", "gemini", "openrouter"],
  note: ["groq", "gemini", "openrouter"],
  quiz: ["groq", "gemini", "openrouter"],
  grade: ["groq", "gemini", "openrouter"],
  podcast: ["groq", "gemini", "openrouter"],
  tags: ["groq", "gemini", "openrouter"],
  test: ["groq", "gemini", "openrouter"],
  outline: ["gemini", "groq", "openrouter"],
  section: ["gemini", "groq", "openrouter"],
};

export type UsageStats = { minuteRequests: number; minuteTokens: number; dayRequests: number };

export type UsageEntry = {
  userId: string | null;
  provider: string;
  model: string;
  task: LLMTask | "stt";
  tokensIn: number;
  tokensOut: number;
  estCostUsd: number;
  ok: boolean;
  error?: string;
};

export type RouterDeps = {
  loadConfigs(): Promise<ProviderConfig[]>;
  adapterFor(cfg: ProviderConfig): LLMProvider | null;
  /** Usage of one model, or of the whole provider when model is undefined. */
  stats(provider: string, model?: string): Promise<UsageStats>;
  log(entry: UsageEntry): Promise<void>;
  now?: () => Date;
};

export type CallOptions<S extends ZodType | undefined = undefined> = {
  task: LLMTask;
  messages: ChatMessage[];
  json?: boolean;
  schema?: S;
  maxTokens?: number;
  temperature?: number;
  aiTier?: AiTier;
  userId?: string | null;
  /** Restrict to one provider row (admin "test call"). */
  onlyConfigId?: string;
  /** Total time for every attempt of this call (routes run for at most 60 s). */
  budgetMs?: number;
};

/** Default time budget of one call: fits a 60 s route with room to save the result. */
export const DEFAULT_BUDGET_MS = 50_000;

/** How long one model may take before the next is tried: longer answers get more time. Exported for tests. */
export function attemptTimeoutMs(maxTokens = 2048): number {
  return Math.max(20_000, Math.min(45_000, 15_000 + maxTokens * 15));
}

export type CallResult<T> =
  | { status: "ok"; text: string; data: T; provider: string; model: string; tokensIn: number; tokensOut: number }
  | { status: "quota_exhausted"; retryAfter: Date; errors: string[] }
  | { status: "failed"; error: string; errors: string[] };

/** Per provider cooldowns after a 429 (per server instance). */
const cooldowns = new Map<string, number>();
/** How long a provider that refuses access (401/403: bad key, blocked network) is skipped. */
export const ACCESS_DENIED_COOLDOWN_MS = 15 * 60_000;
/** How long a model that was overloaded (5xx), timed out or answered nothing is skipped. */
export const BUSY_COOLDOWN_MS = 60_000;
/** Providers whose free limits are per account, not per model. */
const ACCOUNT_WIDE_LIMITS = new Set(["openrouter"]);

export function resetCooldowns() {
  cooldowns.clear();
}

function startOfNextUtcDay(now: Date) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

/** Orders eligible providers for a task and tier. Pure — exported for tests. */
export function orderCandidates(configs: ProviderConfig[], task: LLMTask, tier: AiTier): ProviderConfig[] {
  const pref = TASK_PREFERENCE[task] ?? [];
  const eligible = configs.filter(
    (c) =>
      c.enabled &&
      c.model &&
      c.tiers.includes(tier) &&
      (c.tasks.length === 0 || c.tasks.includes(task)) &&
      // free_only users NEVER get a paid provider, whatever the row says.
      !(tier === "free_only" && c.isPaid),
  );
  const prefIndex = (p: string) => {
    const i = pref.indexOf(p);
    return i === -1 ? pref.length : i;
  };
  return eligible.sort((a, b) => {
    if (tier === "paid_first" && a.isPaid !== b.isPaid) return a.isPaid ? -1 : 1;
    const aExplicit = a.tasks.includes(task) ? 0 : 1;
    const bExplicit = b.tasks.includes(task) ? 0 : 1;
    if (aExplicit !== bExplicit) return aExplicit - bExplicit;
    if (aExplicit === 0) return a.priority - b.priority;
    const byPref = prefIndex(a.provider) - prefIndex(b.provider);
    return byPref !== 0 ? byPref : a.priority - b.priority;
  });
}

function approxTokens(messages: ChatMessage[]) {
  return Math.ceil(messages.reduce((n, m) => n + m.content.length, 0) / 4);
}

export function createRouter(deps: RouterDeps) {
  const now = deps.now ?? (() => new Date());

  async function callLLM<S extends ZodType | undefined = undefined>(
    opts: CallOptions<S>,
  ): Promise<CallResult<S extends ZodType ? z.infer<S> : string>> {
    type Out = S extends ZodType ? z.infer<S> : string;
    const tier = opts.aiTier ?? "free_only";
    const configs = await deps.loadConfigs();
    let candidates = orderCandidates(configs, opts.task, tier);
    if (opts.onlyConfigId) {
      const only = configs.find((c) => c.id === opts.onlyConfigId);
      candidates = only && only.model && !(tier === "free_only" && only.isPaid) ? [only] : [];
    }
    const errors: string[] = [];
    let earliestRetry: number | null = null;
    const noteRetry = (t: number) => {
      earliestRetry = earliestRetry === null ? t : Math.min(earliestRetry, t);
    };
    const estTokens = approxTokens(opts.messages) + (opts.maxTokens ?? 2048);
    const started = now().getTime();
    const budget = opts.budgetMs ?? DEFAULT_BUDGET_MS;
    const wantJson = Boolean(opts.json || opts.schema);

    for (const cfg of candidates) {
      if (budget - (now().getTime() - started) < 8_000) {
        // Out of time for this request: the browser calls again in a moment.
        errors.push("time budget used");
        noteRetry(now().getTime() + 5_000);
        break;
      }
      const adapter = deps.adapterFor(cfg);
      if (!adapter) {
        errors.push(`${cfg.provider}: no adapter or API key`);
        continue;
      }
      const key = `${cfg.provider}:${cfg.model}`;
      const t = now().getTime();
      const denied = cooldowns.get(`${cfg.provider}:*`);
      if (denied && denied > t) {
        // Not a quota problem, so it doesn't set the retry time.
        errors.push(`${cfg.provider}: access denied recently, skipped`);
        continue;
      }
      const cool = cooldowns.get(key);
      if (cool && cool > t) {
        errors.push(`${key}: cooling down`);
        noteRetry(cool);
        continue;
      }

      const s = await deps.stats(cfg.provider, ACCOUNT_WIDE_LIMITS.has(cfg.provider) ? undefined : cfg.model);
      if (cfg.rpd != null && s.dayRequests >= cfg.rpd) {
        errors.push(`${key}: daily limit`);
        noteRetry(startOfNextUtcDay(now()).getTime());
        continue;
      }
      if (cfg.rpm != null && s.minuteRequests >= cfg.rpm) {
        errors.push(`${key}: per-minute limit`);
        noteRetry(t + 60_000);
        continue;
      }
      if (cfg.tpm != null && s.minuteTokens + estTokens > cfg.tpm && s.minuteTokens > 0) {
        errors.push(`${key}: tokens-per-minute limit`);
        noteRetry(t + 60_000);
        continue;
      }

      let messages = opts.messages;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const remaining = budget - (now().getTime() - started);
          const r = await adapter.chat({
            model: cfg.model,
            messages,
            json: wantJson,
            maxTokens: opts.maxTokens,
            temperature: opts.temperature,
            signal: AbortSignal.timeout(Math.max(5_000, Math.min(remaining, attemptTimeoutMs(opts.maxTokens)))),
          });
          await deps.log({
            userId: opts.userId ?? null,
            provider: cfg.provider,
            model: cfg.model, // the configured ID (limits are counted by it), not the served version
            task: opts.task,
            tokensIn: r.tokensIn,
            tokensOut: r.tokensOut,
            estCostUsd: adapter.estimateCost(r.tokensIn, r.tokensOut),
            ok: true,
          });
          if (!opts.schema) {
            return { status: "ok", text: r.text, data: r.text as Out, provider: cfg.provider, model: r.model, tokensIn: r.tokensIn, tokensOut: r.tokensOut };
          }
          const parsed = parseWithSchema(r.text, opts.schema);
          if (parsed.ok) {
            return { status: "ok", text: r.text, data: parsed.data as Out, provider: cfg.provider, model: r.model, tokensIn: r.tokensIn, tokensOut: r.tokensOut };
          }
          if (attempt === 0) {
            // One repair retry with the validation error attached.
            messages = [
              ...opts.messages,
              { role: "assistant", content: r.text.slice(0, 12_000) },
              {
                role: "user",
                content: `Your reply was not valid JSON for the required schema. Problems: ${parsed.error}. Reply again with ONLY the corrected JSON object, nothing else.`,
              },
            ];
            continue;
          }
          return { status: "failed", error: `invalid_output: ${parsed.error}`, errors: [...errors, `${key}: invalid output`] };
        } catch (e) {
          const err = e instanceof ProviderError ? e : new ProviderError((e as Error).message, null, true);
          await deps.log({
            userId: opts.userId ?? null,
            provider: cfg.provider,
            model: cfg.model,
            task: opts.task,
            tokensIn: 0,
            tokensOut: 0,
            estCostUsd: 0,
            ok: false,
            error: err.message.slice(0, 500),
          });
          errors.push(`${key}: ${err.message.slice(0, 120)}`);
          if (err.status === 429) {
            const until = now().getTime() + (err.retryAfterMs ?? 60_000);
            cooldowns.set(key, until);
            noteRetry(until);
          } else if (err.status === 401 || err.status === 403) {
            // Key rejected or network blocked: every model of this provider will fail the same way.
            cooldowns.set(`${cfg.provider}:*`, now().getTime() + ACCESS_DENIED_COOLDOWN_MS);
          } else if (err.retryable) {
            // Overloaded, timed out or empty: skip this model for a minute so the next papers don't wait on it again.
            const until = now().getTime() + BUSY_COOLDOWN_MS;
            cooldowns.set(key, until);
            noteRetry(until);
          }
          break; // next provider
        }
      }
    }

    if (candidates.length === 0) {
      return { status: "failed", error: "no_providers: no enabled AI provider for this task and tier", errors };
    }
    if (earliestRetry !== null) {
      return { status: "quota_exhausted", retryAfter: new Date(earliestRetry), errors };
    }
    return { status: "failed", error: errors.join(" | ") || "no providers", errors };
  }

  return { callLLM };
}
