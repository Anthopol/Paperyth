import type { LLMProvider, LLMRequest, LLMResult } from "../types";
import { postJson } from "./http";
import { ProviderError } from "../types";

/** A body patch tried when a "thinking" model spends its whole token budget reasoning. */
export type ThinkingRetry = (maxTokens: number) => Record<string, unknown>;

type Opts = {
  id: string;
  baseUrl: string;
  apiKey: string;
  costInPerM?: number;
  costOutPerM?: number;
  headers?: Record<string, string>;
  /** Some free models reject response_format; then JSON is requested in the prompt only. */
  supportsJsonMode?: boolean;
  /**
   * Tried in order when a reply comes back empty with finish_reason "length"
   * (reasoning models burn max_tokens before answering). A 400 from a patch
   * (e.g. "reasoning is mandatory") moves on to the next one.
   */
  thinkingRetries?: ThinkingRetry[];
};

type ChatCompletion = {
  choices?: { message?: { content?: string | null }; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  model?: string;
};

/** Adapter for OpenAI-compatible chat endpoints (Groq, OpenRouter, and later OpenAI). */
export function openAICompatible(o: Opts): LLMProvider {
  return {
    id: o.id,
    async chat(req: LLMRequest): Promise<LLMResult> {
      const maxTokens = req.maxTokens ?? 2048;
      const body: Record<string, unknown> = {
        model: req.model,
        messages: req.messages,
        max_tokens: maxTokens,
        temperature: req.temperature ?? 0.4,
      };
      if (req.json && o.supportsJsonMode !== false) body.response_format = { type: "json_object" };
      const send = async (patch: Record<string, unknown> = {}) =>
        (await postJson(
          `${o.baseUrl}/chat/completions`,
          { ...body, ...patch },
          { authorization: `Bearer ${o.apiKey}`, ...(o.headers ?? {}) },
          req.signal,
        )) as ChatCompletion;

      let data = await send();
      let text = data.choices?.[0]?.message?.content ?? "";
      let ranOut = !text && data.choices?.[0]?.finish_reason === "length";
      if (ranOut) {
        for (const patch of o.thinkingRetries ?? []) {
          try {
            data = await send(patch(maxTokens));
          } catch (e) {
            if (e instanceof ProviderError && e.status === 400) continue;
            throw e;
          }
          text = data.choices?.[0]?.message?.content ?? "";
          if (text) break;
          ranOut = data.choices?.[0]?.finish_reason === "length";
        }
      }
      if (!text) throw new ProviderError(ranOut ? "empty completion: the model used its whole budget thinking" : "empty completion", null, true);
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
