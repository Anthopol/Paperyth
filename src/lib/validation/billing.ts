import { z } from "zod";

export const checkoutSchema = z.object({ priceId: z.string().uuid() });
export const verifySchema = z.object({ reference: z.string().trim().min(4).max(200).regex(/^[A-Za-z0-9._=-]+$/) });
export const gatewayParam = z.object({ gateway: z.string().regex(/^[a-z0-9_-]{2,40}$/) });
