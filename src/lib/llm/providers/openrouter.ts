import { openAICompatible } from "./openai-compatible";
import { env } from "@/lib/env";

export function openRouterProvider(apiKey: string, cost = { in: 0, out: 0 }) {
  return openAICompatible({
    id: "openrouter",
    baseUrl: "https://openrouter.ai/api/v1",
    apiKey,
    costInPerM: cost.in,
    costOutPerM: cost.out,
    supportsJsonMode: false,
    headers: { "HTTP-Referer": env.appUrl(), "X-Title": "Paperyth" },
    // Free "thinking" models can spend max_tokens reasoning and answer nothing:
    // first try with reasoning off, then (models where it is mandatory) with room to think.
    thinkingRetries: [() => ({ reasoning: { enabled: false } }), (max) => ({ reasoning: { effort: "low" }, max_tokens: max * 4 })],
  });
}
