import "server-only";
import type { ZodType, z } from "zod";
import { consume, consumeOrThrow, getEntitlements } from "@/lib/entitlements";
import { QuotaExhaustedError } from "@/lib/errors";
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
export async function aiForUser(
  userId: string,
  opts: Omit<CallOptions<ZodType | undefined>, "aiTier" | "userId">,
) {
  const ent = await getEntitlements(userId);
  await consumeOrThrow(userId, "ai_requests_per_day");
  try {
    return await llm({ ...(opts as CallOptions<undefined>), aiTier: ent.ai_tier, userId });
  } catch (e) {
    // The shared free models were busy: that's not the user's fault, so give the request back.
    if (e instanceof QuotaExhaustedError)
      await consume(userId, "ai_requests_per_day", -1).catch(() => undefined);
    throw e;
  }
}
