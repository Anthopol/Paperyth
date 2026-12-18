import "server-only";
import type { ZodType, z } from "zod";
import { consumeOrThrow, getEntitlements } from "@/lib/entitlements";
import { llm } from "@/lib/llm";
import type { CallOptions } from "@/lib/llm/router";

/**
 * The only way routes call the AI on a user's behalf: checks and increments the
 * user's daily AI allowance, then calls the router with their ai_tier.
 */
export async function aiForUser<S extends ZodType>(
  userId: string,
  opts: Omit<CallOptions<S>, "aiTier" | "userId"> & { schema: S },
): Promise<{ data: z.infer<S>; model: string; provider: string }>;
export async function aiForUser(
  userId: string,
  opts: Omit<CallOptions<undefined>, "aiTier" | "userId">,
): Promise<{ data: string; model: string; provider: string }>;
export async function aiForUser(userId: string, opts: Omit<CallOptions<ZodType | undefined>, "aiTier" | "userId">) {
  const ent = await getEntitlements(userId);
  await consumeOrThrow(userId, "ai_requests_per_day");
  return llm({ ...(opts as CallOptions<undefined>), aiTier: ent.ai_tier, userId });
}
