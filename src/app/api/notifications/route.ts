import { z } from "zod";
import { json, parseBody, withUser } from "@/lib/api";

export const GET = withUser(async ({ supabase }) => {
  const { data } = await supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(100);
  return json({ notifications: data ?? [] });
});

/** Mark notifications as read (all, or the given ids). */
export const POST = withUser(async ({ req, supabase, user }) => {
  const { ids } = await parseBody(req, z.object({ ids: z.array(z.string().uuid()).max(200).optional() }));
  let q = supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", user.id).is("read_at", null);
  if (ids?.length) q = q.in("id", ids);
  await q;
  return json({ ok: true });
});
