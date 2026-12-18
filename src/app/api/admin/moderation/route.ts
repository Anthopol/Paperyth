import { json } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";

/** Public pages (newest first) and past moderation actions. */
export const GET = withAdmin(async ({ db }) => {
  const [{ data: pages }, { data: actions }] = await Promise.all([
    db.from("syntheses").select("id, title, public_slug, published_at, user_id, word_count").eq("visibility", "public").order("published_at", { ascending: false }).limit(300),
    db.from("moderation_actions").select("*").order("created_at", { ascending: false }).limit(100),
  ]);
  const ids = [...new Set(((pages ?? []) as { user_id: string }[]).map((p) => p.user_id))];
  const { data: owners } = ids.length ? await db.from("profiles").select("id, email, display_name").in("id", ids) : { data: [] };
  const byId = new Map(((owners ?? []) as { id: string }[]).map((o) => [o.id, o]));
  return json({ pages: ((pages ?? []) as { user_id: string }[]).map((p) => ({ ...p, owner: byId.get(p.user_id) ?? null })), actions: actions ?? [] });
});
