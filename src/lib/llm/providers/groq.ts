import { openAICompatible } from "./openai-compatible";

export const GROQ_BASE_URL = "https://api.groq.com/openai/v1";

export function groqProvider(apiKey: string, cost = { in: 0, out: 0 }) {
  return openAICompatible({
    id: "groq",
    baseUrl: GROQ_BASE_URL,
    apiKey,
    costInPerM: cost.in,
    costOutPerM: cost.out,
    // gpt-oss style reasoning models: think less, with more room. Models without the setting reply 400 and are skipped.
    thinkingRetries: [(max) => ({ reasoning_effort: "low", max_tokens: max * 3 })],
  });
}
