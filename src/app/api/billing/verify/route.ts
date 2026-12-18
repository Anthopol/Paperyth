import { json, parseBody, withUser } from "@/lib/api";
import { verifySchema } from "@/lib/validation/billing";
import { confirmCheckout } from "@/lib/payments/service";

/** Callback page step: verifies the payment with the gateway (safe to call twice). */
export const POST = withUser(async ({ req, user }) => {
  const { reference } = await parseBody(req, verifySchema);
  return json(await confirmCheckout(user.id, reference));
});
