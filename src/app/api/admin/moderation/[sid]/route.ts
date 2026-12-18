import { json, parseBody, parseParams, uuid } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { unpublishSchema } from "@/lib/validation/admin";
import { sendEmail } from "@/lib/email/send";
import { HttpError } from "@/lib/errors";

/** Unpublish with a reason; the owner is notified in-app (and by email when configured). */
export const POST = withAdmin<{ sid: string }>(async ({ req, db, user, params, audit }) => {
  const sid = parseParams(params.sid, uuid);
  const { reason } = await parseBody(req, unpublishSchema);
  const { data } = await db.from("syntheses").select("id, title, user_id, visibility").eq("id", sid).maybeSingle();
  if (!data) throw new HttpError(404, "not_found");
  const syn = data as { id: string; title: string | null; user_id: string };
  const { error } = await db.from("syntheses").update({ visibility: "private" }).eq("id", sid);
  if (error) throw error;
  await db.from("moderation_actions").insert({ synthesis_id: sid, admin_id: user.id, action: "unpublish", reason });
  await db.from("notifications").insert({ user_id: syn.user_id, kind: "moderation", body: `Your public page "${syn.title ?? "Untitled"}" was unpublished by a moderator. Reason: ${reason}` });
  const { data: owner } = await db.from("profiles").select("email").eq("id", syn.user_id).maybeSingle();
  const email = (owner as { email: string | null } | null)?.email;
  if (email) await sendEmail(email, "moderation", { title: syn.title ?? "Untitled", reason });
  await audit("moderation.unpublished", sid, { reason, owner: syn.user_id });
  return json({ ok: true });
});
