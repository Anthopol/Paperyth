import { z } from "zod";
import { json, parseBody, withUser } from "@/lib/api";
import { getSetting } from "@/lib/settings";
import { HttpError } from "@/lib/errors";

const bodySchema = z.object({
  // Embedded on the user's device (all-MiniLM-L6-v2, 384-d). No AI quota is used.
  embedding: z.array(z.number().finite()).length(384),
});

type Match = { paper_id: string; collection_id: string; similarity: number };

/** Papers in your kept sets that are close in meaning to a search, via pgvector. */
export const POST = withUser(async ({ req, supabase }) => {
  if (!(await getSetting("flag_semantic_search"))) throw new HttpError(404, "not_found");
  const { embedding } = await parseBody(req, bodySchema);
  const { data, error } = await supabase.rpc("match_my_papers", { p_embedding: JSON.stringify(embedding), p_limit: 24 });
  if (error) throw error;
  const rows = ((data ?? []) as Match[]).filter((r) => r.similarity >= 0.3);
  if (!rows.length) return json({ matches: [] });
  const paperIds = [...new Set(rows.map((r) => r.paper_id))];
  const colIds = [...new Set(rows.map((r) => r.collection_id))];
  const [{ data: papers }, { data: cols }] = await Promise.all([
    supabase.from("papers").select("id, title, year").in("id", paperIds),
    supabase.from("collections").select("id, topic").in("id", colIds),
  ]);
  const p = new Map(((papers ?? []) as { id: string; title: string; year: number | null }[]).map((x) => [x.id, x]));
  const c = new Map(((cols ?? []) as { id: string; topic: string }[]).map((x) => [x.id, x.topic]));
  const seen = new Set<string>();
  const matches = rows
    .filter((r) => (seen.has(r.paper_id) ? false : (seen.add(r.paper_id), true)))
    .slice(0, 12)
    .map((r) => ({ paperId: r.paper_id, title: p.get(r.paper_id)?.title ?? "Untitled", year: p.get(r.paper_id)?.year ?? null, collectionId: r.collection_id, topic: c.get(r.collection_id) ?? "", similarity: Math.round(r.similarity * 100) / 100 }));
  return json({ matches });
});
