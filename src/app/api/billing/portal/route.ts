import { json, withUser } from "@/lib/api";
import { manageLink } from "@/lib/payments/service";

/** A gateway-hosted page where the user can update their card. */
export const POST = withUser(async ({ user }) => json(await manageLink(user.id)));
