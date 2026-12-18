import type { LLMProvider, LLMRequest, LLMResult } from "../types";
import { postJson } from "./http";
import { ProviderError } from "../types";

type Opts = {
  id: string;
  baseUrl: string;
  apiKey: string;
  costInPerM?: number;
  costOutPerM?: number;
  headers?: Record<string, string>;
  /** Some free models reject response_format; then JSON is requested in the prompt only. */
  supportsJsonMode?: boolean;
};

type ChatCompletion = {
  choices?: { message?: { content?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  model?: string;
};

/** Adapter for OpenAI-compatible chat endpoints (Groq, OpenRouter, and later OpenAI). */
export function openAICompatible(o: Opts): LLMProvider {
  return {
    id: o.id,
    async chat(req: LLMRequest): Promise<LLMResult> {
      const body: Record<string, unknown> = {
        model: req.model,
        messages: req.messages,
        max_tokens: req.maxTokens ?? 2048,
        temperature: req.temperature ?? 0.4,
      };
      if (req.json && o.supportsJsonMode !== false) body.response_format = { type: "json_object" };
      const data = (await postJson(
        `${o.baseUrl}/chat/completions`,
        body,
        { authorization: `Bearer ${o.apiKey}`, ...(o.headers ?? {}) },
        req.signal,
      )) as ChatCompletion;
      const text = data.choices?.[0]?.message?.content ?? "";
      if (!text) throw new ProviderError("empty completion", null, true);
      return {
        text,
        tokensIn: data.usage?.prompt_tokens ?? 0,
        tokensOut: data.usage?.completion_tokens ?? 0,
        model: data.model ?? req.model,
      };
    },
    estimateCost(tokensIn, tokensOut) {
      return ((o.costInPerM ?? 0) * tokensIn + (o.costOutPerM ?? 0) * tokensOut) / 1_000_000;
    },
  };
}
