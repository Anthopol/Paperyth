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
  });
}
