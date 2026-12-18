import { json } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { regenerateRecoveryCodes } from "@/lib/admin/codes";

/** New recovery codes (old ones stop working). Shown once. */
export const POST = withAdmin(async ({ db, user, audit }) => {
  const codes = await regenerateRecoveryCodes(db, user.id);
  await audit("admin.recovery_codes.regenerated", user.id, { count: codes.length });
  return json({ codes });
});
