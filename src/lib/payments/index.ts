import "server-only";
import { env } from "@/lib/env";
import { createPaystack } from "./paystack";
import type { PaymentGateway } from "./types";

/**
 * Gateway registry. Adding a gateway = one adapter file + its key + an entry here,
 * then list it in the `active_gateways` setting from the admin panel.
 */
const factories: Record<string, () => PaymentGateway | null> = {
  paystack: () => {
    const secret = env.paystackSecret();
    return secret ? createPaystack({ secret }) : null;
  },
};

const overrides = new Map<string, PaymentGateway | null>();

/** Tests swap gateways in (null = not configured). */
export function setGateway(id: string, gw: PaymentGateway | null | undefined) {
  if (gw === undefined) overrides.delete(id);
  else overrides.set(id, gw);
}

/** The adapter for `id`, or null when it's unknown or its key isn't set. */
export function getGateway(id: string): PaymentGateway | null {
  if (overrides.has(id)) return overrides.get(id) ?? null;
  return factories[id]?.() ?? null;
}

export const KNOWN_GATEWAYS = Object.keys(factories);
