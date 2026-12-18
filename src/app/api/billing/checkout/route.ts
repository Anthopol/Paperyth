import { json, parseBody, withUser } from "@/lib/api";
import { checkoutSchema } from "@/lib/validation/billing";
import { startCheckout } from "@/lib/payments/service";

/** Starts a hosted checkout; the browser redirects to the returned URL. */
export const POST = withUser(async ({ req, user, profile }) => {
  const { priceId } = await parseBody(req, checkoutSchema);
  return json(await startCheckout({ id: user.id, email: profile.email ?? user.email }, priceId));
});
