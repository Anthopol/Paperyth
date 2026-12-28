import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createRouter, orderCandidates, resetCooldowns, type UsageEntry, type UsageStats } from "@/lib/llm/router";
import { ProviderError, type LLMProvider, type ProviderConfig, type LLMRequest } from "@/lib/llm/types";
import { rowsToConfigs } from "@/lib/llm/config";
import { openAICompatible } from "@/lib/llm/providers/openai-compatible";
import { geminiProvider } from "@/lib/llm/providers/gemini";
import { jsonResponse, mockFetch } from "./helpers/fetch";

function cfg(p: Partial<ProviderConfig> & { provider: string }): ProviderConfig {
  return {
    id: p.provider,
    model: `${p.provider}-model`,
    tasks: [],
    priority: 10,
    enabled: true,
    isPaid: false,
    rpm: null,
    rpd: null,
    tpm: null,
    costInPerM: 0,
    costOutPerM: 0,
    tiers: ["free_only", "paid_first"],
    ...p,
  };
}

type Script = (req: LLMRequest) => string | Error;

function harness(configs: ProviderConfig[], scripts: Record<string, Script>, stats: Record<string, Partial<UsageStats>> = {}) {
  const log: UsageEntry[] = [];
  const calls: string[] = [];
  const adapters: Record<string, LLMProvider> = {};
  for (const [id, script] of Object.entries(scripts)) {
    adapters[id] = {
      id,
      async chat(req) {
        calls.push(id);
        const out = script(req);
        if (out instanceof Error) throw out;
        return { text: out, tokensIn: 10, tokensOut: 5, model: req.model };
      },
      estimateCost: (i, o) => (i + o) / 1000,
    };
  }
  const router = createRouter({
    loadConfigs: async () => configs,
    adapterFor: (c) => adapters[c.provider] ?? null,
    stats: async (p) => ({ minuteRequests: 0, minuteTokens: 0, dayRequests: 0, ...(stats[p] ?? {}) }),
    log: async (e) => {
      log.push(e);
    },
    now: () => new Date("2026-12-18T12:00:00Z"),
  });
  return { router, log, calls };
}

const msgs = [{ role: "user" as const, content: "hi" }];
const rateLimited = () => new ProviderError("HTTP 429", 429, true, 20_000);

beforeEach(() => resetCooldowns());

describe("LLM router", () => {
  it("falls back to the next provider on 429", async () => {
    const h = harness([cfg({ provider: "groq" }), cfg({ provider: "gemini" })], {
      groq: rateLimited,
      gemini: () => "hello",
    });
    const r = await h.router.callLLM({ task: "plan", messages: msgs });
    expect(r.status).toBe("ok");
    if (r.status === "ok") expect(r.provider).toBe("gemini");
    expect(h.calls).toEqual(["groq", "gemini"]);
  });

  it("falls back on 5xx and network errors too", async () => {
    const h = harness([cfg({ provider: "groq" }), cfg({ provider: "gemini" }), cfg({ provider: "openrouter" })], {
      groq: () => new ProviderError("HTTP 503", 503, true),
      gemini: () => new ProviderError("network: timeout", null, true),
      openrouter: () => "ok",
    });
    const r = await h.router.callLLM({ task: "note", messages: msgs });
    expect(r.status === "ok" && r.provider).toBe("openrouter");
  });

  it("returns quota_exhausted with retryAfter when every provider is rate limited", async () => {
    const h = harness([cfg({ provider: "groq" }), cfg({ provider: "gemini" })], { groq: rateLimited, gemini: rateLimited });
    const r = await h.router.callLLM({ task: "plan", messages: msgs });
    expect(r.status).toBe("quota_exhausted");
    if (r.status === "quota_exhausted") expect(r.retryAfter.toISOString()).toBe("2026-12-18T12:00:20.000Z");
  });

  it("skips providers over their daily limit without calling them", async () => {
    const h = harness([cfg({ provider: "groq", rpd: 5 }), cfg({ provider: "gemini" })], { groq: () => "x", gemini: () => "y" }, { groq: { dayRequests: 5 } });
    const r = await h.router.callLLM({ task: "plan", messages: msgs });
    expect(r.status === "ok" && r.provider).toBe("gemini");
    expect(h.calls).toEqual(["gemini"]);
  });

  it("reports the next UTC midnight when only daily limits are left", async () => {
    const h = harness([cfg({ provider: "groq", rpd: 1 })], { groq: () => "x" }, { groq: { dayRequests: 1 } });
    const r = await h.router.callLLM({ task: "plan", messages: msgs });
    expect(r.status === "quota_exhausted" && r.retryAfter.toISOString()).toBe("2026-12-19T00:00:00.000Z");
  });

  it("repairs invalid JSON once, with the error message attached", async () => {
    let n = 0;
    const schema = z.object({ answer: z.number() });
    const h = harness([cfg({ provider: "groq" })], {
      groq: (req) => {
        n++;
        if (n === 1) return '{"answer": "not a number"}';
        expect(req.messages.at(-1)?.content).toMatch(/answer/);
        return '```json\n{"answer": 42}\n```';
      },
    });
    const r = await h.router.callLLM({ task: "plan", messages: msgs, schema });
    expect(r.status).toBe("ok");
    if (r.status === "ok") expect(r.data).toEqual({ answer: 42 });
    expect(n).toBe(2);
  });

  it("fails cleanly after the single repair retry", async () => {
    const h = harness([cfg({ provider: "groq" }), cfg({ provider: "gemini" })], { groq: () => "nope", gemini: () => "{}" });
    const r = await h.router.callLLM({ task: "plan", messages: msgs, schema: z.object({ a: z.string() }) });
    expect(r.status).toBe("failed");
    expect(h.calls).toEqual(["groq", "groq"]);
  });

  it("logs every attempt with user, task, tokens and estimated cost", async () => {
    const h = harness([cfg({ provider: "groq" }), cfg({ provider: "gemini" })], { groq: rateLimited, gemini: () => "fine" });
    await h.router.callLLM({ task: "note", messages: msgs, userId: "u1" });
    expect(h.log).toHaveLength(2);
    expect(h.log.find((l) => !l.ok)).toMatchObject({ provider: "groq", task: "note", userId: "u1" });
    expect(h.log.find((l) => l.ok)).toMatchObject({ provider: "gemini", tokensIn: 10, tokensOut: 5, estCostUsd: 0.015 });
  });

  it("never lets a free_only user reach a paid provider", async () => {
    const paid = cfg({ provider: "paidai", isPaid: true, priority: 0, tasks: ["plan"], tiers: ["free_only", "paid_first"] });
    const h = harness([paid, cfg({ provider: "groq" })], { paidai: () => "paid!", groq: () => "free" });
    const r = await h.router.callLLM({ task: "plan", messages: msgs, aiTier: "free_only" });
    expect(r.status === "ok" && r.provider).toBe("groq");
    expect(h.calls).not.toContain("paidai");
    // even when forced through the admin test-call path
    const forced = await h.router.callLLM({ task: "plan", messages: msgs, aiTier: "free_only", onlyConfigId: "paidai" });
    expect(forced.status).toBe("failed");
  });

  it("tries paid providers first for paid_first users", () => {
    const order = orderCandidates(
      [cfg({ provider: "groq" }), cfg({ provider: "paidai", isPaid: true, priority: 50 })],
      "plan",
      "paid_first",
    );
    expect(order.map((c) => c.provider)).toEqual(["paidai", "groq"]);
  });

  it("uses the per-task preference order", () => {
    const configs = [cfg({ provider: "openrouter" }), cfg({ provider: "groq" }), cfg({ provider: "gemini" })];
    expect(orderCandidates(configs, "plan", "free_only").map((c) => c.provider)).toEqual(["groq", "gemini", "openrouter"]);
    expect(orderCandidates(configs, "section", "free_only").map((c) => c.provider)).toEqual(["gemini", "groq", "openrouter"]);
  });

  it("skips disabled rows and rows without a model", () => {
    const configs = [cfg({ provider: "groq", enabled: false }), cfg({ provider: "gemini", model: "" })];
    expect(orderCandidates(configs, "plan", "free_only")).toHaveLength(0);
  });
});

describe("provider config", () => {
  it("expands a null-model row into the env model list", () => {
    const configs = rowsToConfigs([
      { id: "r1", provider: "openrouter", model: null, tasks: [], priority: 30, enabled: true, is_paid: false, rpm: 20, rpd: 50, tpm: null, cost_in_per_m: 0, cost_out_per_m: 0, tiers: ["free_only"] },
      { id: "r2", provider: "groq", model: "custom-model", tasks: null, priority: 10, enabled: true, is_paid: false, rpm: 30, rpd: 1000, tpm: 6000, cost_in_per_m: "0.5", cost_out_per_m: "1", tiers: null },
    ]);
    expect(configs.map((c) => c.model)).toEqual(["or-model-a:free", "or-model-b:free", "custom-model"]);
    expect(configs[2].costInPerM).toBe(0.5);
  });
});

describe("adapters", () => {
  it("OpenAI-compatible adapter sends JSON mode and maps usage", async () => {
    const f = mockFetch(async (url, init) => {
      expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
      const body = JSON.parse(String(init?.body));
      expect(body.response_format).toEqual({ type: "json_object" });
      expect((init?.headers as Record<string, string>).authorization).toBe("Bearer k");
      return jsonResponse({ choices: [{ message: { content: '{"ok":true}' } }], usage: { prompt_tokens: 7, completion_tokens: 3 }, model: "m" });
    });
    const p = openAICompatible({ id: "groq", baseUrl: "https://api.groq.com/openai/v1", apiKey: "k" });
    const r = await p.chat({ model: "m", messages: msgs, json: true });
    expect(r).toEqual({ text: '{"ok":true}', tokensIn: 7, tokensOut: 3, model: "m" });
    expect(f).toHaveBeenCalledOnce();
  });

  it("maps a 429 to a retryable ProviderError with Retry-After", async () => {
    mockFetch(async () => new Response("slow down", { status: 429, headers: { "retry-after": "12" } }));
    const p = openAICompatible({ id: "groq", baseUrl: "https://x", apiKey: "k" });
    await expect(p.chat({ model: "m", messages: msgs })).rejects.toMatchObject({ status: 429, retryable: true, retryAfterMs: 12_000 });
  });

  it("Gemini adapter maps system prompt, roles and usage", async () => {
    mockFetch(async (url, init) => {
      expect(url).toContain("/models/gem-1:generateContent");
      const body = JSON.parse(String(init?.body));
      expect(body.systemInstruction.parts[0].text).toBe("sys");
      expect(body.contents[0]).toEqual({ role: "user", parts: [{ text: "hi" }] });
      expect(body.generationConfig.responseMimeType).toBe("application/json");
      return jsonResponse({ candidates: [{ content: { parts: [{ text: "{}" }] } }], usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 2 } });
    });
    const r = await geminiProvider("k").chat({ model: "gem-1", json: true, messages: [{ role: "system", content: "sys" }, ...msgs] });
    expect(r.tokensIn).toBe(4);
    expect(r.text).toBe("{}");
  });
});

describe("free-model resilience", () => {
  it("retries a thinking model that spent its budget reasoning, skipping patches it rejects", async () => {
    const bodies: Record<string, unknown>[] = [];
    mockFetch(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      bodies.push(body);
      if (bodies.length === 1) return jsonResponse({ choices: [{ message: { content: null }, finish_reason: "length" }] });
      if (bodies.length === 2) return jsonResponse({ error: { message: "Reasoning is mandatory" } }, 400);
      return jsonResponse({ choices: [{ message: { content: '{"ok":true}' }, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 9 } });
    });
    const p = openAICompatible({
      id: "openrouter",
      baseUrl: "https://x",
      apiKey: "k",
      thinkingRetries: [() => ({ reasoning: { enabled: false } }), (max) => ({ reasoning: { effort: "low" }, max_tokens: max * 4 })],
    });
    const r = await p.chat({ model: "m", messages: msgs, maxTokens: 100 });
    expect(r.text).toBe('{"ok":true}');
    expect(bodies[1].reasoning).toEqual({ enabled: false });
    expect(bodies[2]).toMatchObject({ reasoning: { effort: "low" }, max_tokens: 400 });
  });

  it("an empty reply that did not run out of tokens is not retried", async () => {
    const f = mockFetch(async () => jsonResponse({ choices: [{ message: { content: "" }, finish_reason: "stop" }] }));
    const p = openAICompatible({ id: "x", baseUrl: "https://x", apiKey: "k", thinkingRetries: [() => ({})] });
    await expect(p.chat({ model: "m", messages: msgs })).rejects.toMatchObject({ message: "empty completion", retryable: true });
    expect(f).toHaveBeenCalledOnce();
  });

  it("skips a provider for a while after it refuses access (403), without calling it a quota problem", async () => {
    const denied = () => new ProviderError("HTTP 403: Access denied", 403, false);
    const configs = [cfg({ provider: "groq", id: "g1" }), cfg({ provider: "groq", id: "g2", model: "groq-other" }), cfg({ provider: "gemini" })];
    const { router, calls } = harness(configs, { groq: denied, gemini: () => "hello" });
    const first = await router.callLLM({ task: "note", messages: msgs });
    expect(first.status).toBe("ok");
    expect(calls).toEqual(["groq", "gemini"]); // the second Groq model is skipped too
    const second = await router.callLLM({ task: "note", messages: msgs });
    expect(second.status).toBe("ok");
    expect(calls).toEqual(["groq", "gemini", "gemini"]);
  });

  it("when only a denied provider is left, the result is a failure, not a quota pause", async () => {
    const { router } = harness([cfg({ provider: "groq" })], { groq: () => new ProviderError("HTTP 403", 403, false) });
    expect((await router.callLLM({ task: "note", messages: msgs })).status).toBe("failed");
    expect((await router.callLLM({ task: "note", messages: msgs })).status).toBe("failed");
  });
});

describe("daily limits and busy models", () => {
  it("skips an overloaded (503) model for a minute instead of waiting on it for every paper", async () => {
    const busy = () => new ProviderError("HTTP 503: high demand", 503, true);
    const { router, calls } = harness([cfg({ provider: "gemini" }), cfg({ provider: "openrouter" })], { gemini: busy, openrouter: () => "ok" });
    await router.callLLM({ task: "outline", messages: msgs });
    await router.callLLM({ task: "outline", messages: msgs });
    expect(calls).toEqual(["gemini", "openrouter", "openrouter"]);
  });

  it("checks limits per model for Gemini and Groq, per account for OpenRouter", async () => {
    const asked: [string, string | undefined][] = [];
    const router = createRouter({
      loadConfigs: async () => [cfg({ provider: "gemini", model: "flash", rpd: 20 }), cfg({ provider: "openrouter", model: "x:free", rpd: 50 })],
      adapterFor: (c) => ({ id: c.provider, chat: async () => { throw new ProviderError("HTTP 400", 400, false); }, estimateCost: () => 0 }),
      stats: async (p, m) => {
        asked.push([p, m]);
        return { minuteRequests: 0, minuteTokens: 0, dayRequests: 0 };
      },
      log: async () => undefined,
    });
    await router.callLLM({ task: "outline", messages: msgs });
    expect(asked).toEqual([["gemini", "flash"], ["openrouter", undefined]]);
  });

  it("GEMINI_MODEL and GROQ_MODEL accept a comma-separated list", async () => {
    const before = { g: process.env.GEMINI_MODEL, q: process.env.GROQ_MODEL };
    process.env.GEMINI_MODEL = "gemini-a, gemini-b";
    process.env.GROQ_MODEL = "groq-a";
    const { envModels } = await import("@/lib/llm/config");
    expect(envModels("gemini")).toEqual(["gemini-a", "gemini-b"]);
    expect(envModels("groq")).toEqual(["groq-a"]);
    for (const [k, v] of [["GEMINI_MODEL", before.g], ["GROQ_MODEL", before.q]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
});
