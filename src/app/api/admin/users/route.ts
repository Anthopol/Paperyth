import { json } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";

/** Search users by email, name or username. */
export const GET = withAdmin(async ({ req, db }) => {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  const page = Math.max(0, Number(req.nextUrl.searchParams.get("page") ?? 0) || 0);
  let query = db.from("profiles").select("id, email, display_name, username, role, suspended, created_at").order("created_at", { ascending: false }).range(page * 50, page * 50 + 49);
  if (q) {
    const like = `%${q.replace(/[%_,()]/g, " ")}%`;
    query = query.or(`email.ilike.${like},display_name.ilike.${like},username.ilike.${like}`);
  }
  const { data } = await query;
  const rows = (data ?? []) as { id: string }[];
  const ids = rows.map((r) => r.id);
  const { data: plans } = ids.length ? await db.from("user_plans").select("user_id, plan_id, status, overrides").in("user_id", ids) : { data: [] };
  const byUser = new Map(((plans ?? []) as { user_id: string }[]).map((p) => [p.user_id, p]));
  return json({ users: rows.map((r) => ({ ...r, plan: byUser.get(r.id) ?? null })), page });
});
