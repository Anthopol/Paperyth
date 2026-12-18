import { json, withUser } from "@/lib/api";
import { cancelSubscription } from "@/lib/payments/service";

/** Cancels at the end of the paid period. */
export const POST = withUser(async ({ user }) => json(await cancelSubscription(user.id)));
