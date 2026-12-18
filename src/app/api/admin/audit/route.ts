import { json } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";

export const GET = withAdmin(async ({ req, db }) => {
  const page = Math.max(0, Number(req.nextUrl.searchParams.get("page") ?? 0) || 0);
  const action = (req.nextUrl.searchParams.get("action") ?? "").trim().slice(0, 60);
  let q = db.from("audit_log").select("*").order("created_at", { ascending: false }).range(page * 100, page * 100 + 99);
  if (action) q = q.ilike("action", `${action.replace(/[%_]/g, "")}%`);
  const { data } = await q;
  const rows = (data ?? []) as { admin_id: string | null }[];
  const ids = [...new Set(rows.map((r) => r.admin_id).filter(Boolean))] as string[];
  const { data: admins } = ids.length ? await db.from("profiles").select("id, email, display_name").in("id", ids) : { data: [] };
  const byId = new Map(((admins ?? []) as { id: string }[]).map((a) => [a.id, a]));
  return json({ entries: rows.map((r) => ({ ...r, admin: r.admin_id ? (byId.get(r.admin_id) ?? null) : null })), page });
});
