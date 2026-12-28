import { json, parseBody } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { inviteSchema } from "@/lib/validation/admin";
import { getSetting } from "@/lib/settings";
import { inviteByEmail, inviteCode } from "@/lib/admin/invites";

/** Invites, waitlist and the invite-only switch. */
export const GET = withAdmin(async ({ db }) => {
  const [{ data: invites }, { data: waitlist }, inviteOnly] = await Promise.all([
    db.from("invites").select("*").order("created_at", { ascending: false }).limit(300),
    db.from("waitlist").select("*").order("created_at", { ascending: false }).limit(300),
    getSetting("invite_only"),
  ]);
  return json({ invites: invites ?? [], waitlist: waitlist ?? [], inviteOnly });
});

/**
 * Creates an invite code; emails it when an address is given. Inviting the
 * same address again reuses its open invite (no second email within 10 min).
 */
export const POST = withAdmin(async ({ req, db, user, profile, audit }) => {
  const body = await parseBody(req, inviteSchema);
  const inviterName = profile.display_name ?? "The Paperyth team";
  if (body.email) {
    const r = await inviteByEmail(db, { email: body.email, invitedBy: user.id, inviterName });
    if (r.status !== "duplicate") await audit(r.status === "created" ? "invite.created" : "invite.resent", r.invite.email ?? r.invite.code, { emailed: r.emailed });
    return json({ invite: r.invite, emailed: r.emailed, status: r.status }, r.status === "created" ? 201 : 200);
  }
  const { data, error } = await db.from("invites").insert({ email: null, code: inviteCode(), invited_by: user.id }).select("*").single();
  if (error) throw error;
  await audit("invite.created", (data as { code: string }).code, { emailed: false });
  return json({ invite: data, emailed: false, status: "created" }, 201);
});
