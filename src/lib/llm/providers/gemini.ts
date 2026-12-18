import type { LLMProvider, LLMRequest, LLMResult } from "../types";
import { ProviderError } from "../types";
import { postJson } from "./http";

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  modelVersion?: string;
};

/** Google Gemini REST adapter (generateContent). */
export function geminiProvider(apiKey: string, cost = { in: 0, out: 0 }): LLMProvider {
  return {
    id: "gemini",
    async chat(req: LLMRequest): Promise<LLMResult> {
      const system = req.messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      const contents = req.messages
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
      const body: Record<string, unknown> = {
        contents,
        generationConfig: {
          maxOutputTokens: req.maxTokens ?? 2048,
          temperature: req.temperature ?? 0.4,
          ...(req.json ? { responseMimeType: "application/json" } : {}),
        },
      };
      if (system) body.systemInstruction = { parts: [{ text: system }] };
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(req.model)}:generateContent`;
      const data = (await postJson(url, body, { "x-goog-api-key": apiKey }, req.signal)) as GeminiResponse;
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      if (!text) throw new ProviderError(`empty response (${data.candidates?.[0]?.finishReason ?? "no candidates"})`, null, true);
      return {
        text,
        tokensIn: data.usageMetadata?.promptTokenCount ?? 0,
        tokensOut: data.usageMetadata?.candidatesTokenCount ?? 0,
        model: data.modelVersion ?? req.model,
      };
    },
    estimateCost(tokensIn, tokensOut) {
      return (cost.in * tokensIn + cost.out * tokensOut) / 1_000_000;
    },
  };
}
