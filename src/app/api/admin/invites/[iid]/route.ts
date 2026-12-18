import { json, parseParams, uuid } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { HttpError } from "@/lib/errors";

export const DELETE = withAdmin<{ iid: string }>(async ({ db, params, audit }) => {
  const iid = parseParams(params.iid, uuid);
  const { data } = await db.from("invites").select("id, email, code, used_at").eq("id", iid).maybeSingle();
  if (!data) throw new HttpError(404, "not_found");
  if ((data as { used_at: string | null }).used_at) throw new HttpError(409, "used", "This invite was already used");
  await db.from("invites").delete().eq("id", iid);
  await audit("invite.revoked", (data as { email: string | null; code: string }).email ?? (data as { code: string }).code);
  return json({ ok: true });
});
