import { json, parseParams, uuid } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { HttpError } from "@/lib/errors";
import { inviteByEmail } from "@/lib/admin/invites";

/** Invite someone from the waitlist (creates an invite, emails it, removes them from the list). */
export const POST = withAdmin<{ wid: string }>(async ({ db, user, profile, params, audit }) => {
  const wid = parseParams(params.wid, uuid);
  const { data } = await db.from("waitlist").select("id, email").eq("id", wid).maybeSingle();
  if (!data) throw new HttpError(409, "already_invited", "Already invited");
  const email = (data as { email: string }).email.toLowerCase();
  const r = await inviteByEmail(db, { email, invitedBy: user.id, inviterName: profile.display_name ?? "The Paperyth team" });
  await db.from("waitlist").delete().eq("id", wid);
  if (r.status !== "duplicate") await audit("waitlist.invited", email, { emailed: r.emailed });
  return json({ ok: true, emailed: r.emailed, code: r.invite.code, status: r.status });
});

export const DELETE = withAdmin<{ wid: string }>(async ({ db, params, audit }) => {
  const wid = parseParams(params.wid, uuid);
  const { data } = await db.from("waitlist").select("email").eq("id", wid).maybeSingle();
  if (!data) throw new HttpError(404, "not_found");
  await db.from("waitlist").delete().eq("id", wid);
  await audit("waitlist.removed", (data as { email: string }).email);
  return json({ ok: true });
});
