import { json } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { HttpError } from "@/lib/errors";

/** Removes one of the admin's own lost factors (e.g. after a recovery-code step-up). */
export const DELETE = withAdmin<{ fid: string }>(async ({ db, user, params, audit }) => {
  if (!/^[0-9a-f-]{36}$/.test(params.fid)) throw new HttpError(400, "invalid_params");
  const { error } = await db.auth.admin.mfa.deleteFactor({ userId: user.id, id: params.fid });
  if (error) throw new HttpError(400, "factor_delete_failed", error.message);
  await audit("admin.factor.removed", user.id, { factorId: params.fid });
  return json({ ok: true });
});
