export type LLMTask =
  | "plan"
  | "note"
  | "outline"
  | "section"
  | "quiz"
  | "grade"
  | "podcast"
  | "tags"
  | "test";

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export type LLMRequest = {
  model: string;
  messages: ChatMessage[];
  json?: boolean;
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
};

export type LLMResult = { text: string; tokensIn: number; tokensOut: number; model: string };

/** Adapter interface: one file per provider in ./providers. */
export interface LLMProvider {
  id: string;
  chat(req: LLMRequest): Promise<LLMResult>;
  estimateCost(tokensIn: number, tokensOut: number): number;
}

export type AiTier = "free_only" | "paid_first";

/** A provider + model row, from the ai_providers table merged with env defaults. */
export type ProviderConfig = {
  id: string;
  provider: string;
  model: string;
  tasks: string[];
  priority: number;
  enabled: boolean;
  isPaid: boolean;
  rpm: number | null;
  rpd: number | null;
  tpm: number | null;
  costInPerM: number;
  costOutPerM: number;
  tiers: AiTier[];
};

/** Thrown by adapters. Retryable errors (429, 5xx, timeouts) move the router to the next provider. */
export class ProviderError extends Error {
  constructor(
    message: string,
    public status: number | null,
    public retryable: boolean,
    public retryAfterMs?: number,
  ) {
    super(message);
  }
}
