import { openAICompatible } from "./openai-compatible";

export const GROQ_BASE_URL = "https://api.groq.com/openai/v1";

export function groqProvider(apiKey: string, cost = { in: 0, out: 0 }) {
  return openAICompatible({ id: "groq", baseUrl: GROQ_BASE_URL, apiKey, costInPerM: cost.in, costOutPerM: cost.out });
}
