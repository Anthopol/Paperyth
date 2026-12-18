import { json, withUser } from "@/lib/api";
import { graphQuerySchema } from "@/lib/validation/library";

const MAX_PAPERS = 400;

export type GraphNode = { id: string; kind: "synthesis" | "paper" | "tag"; label: string; href: string; year?: number | null; size: number };
export type GraphEdge = { source: string; target: string; kind: "uses" | "cites" | "similar" | "tagged"; weight: number };

type Col = { id: string; topic: string; tags: string[]; created_at: string; syntheses: { title: string } | { title: string }[] | null };

/**
 * Knowledge map: syntheses, their papers and tags. Edges: synthesis→paper,
 * paper→paper (cites, or similar with cosine > 0.75 via pgvector), synthesis→tag.
 */
export const GET = withUser(async ({ req, supabase }) => {
  const sp = req.nextUrl.searchParams;
  const f = graphQuerySchema.parse({ tag: sp.get("tag") || undefined, from: sp.get("from") || undefined, to: sp.get("to") || undefined });

  let q = supabase.from("collections").select("id, topic, tags, created_at, syntheses(title)").order("created_at", { ascending: false }).limit(200);
  if (f.tag) q = q.contains("tags", [f.tag.toLowerCase()]);
  if (f.from) q = q.gte("created_at", `${f.from}-01-01`);
  if (f.to) q = q.lt("created_at", `${f.to + 1}-01-01`);
  const cols = ((await q).data ?? []) as Col[];

  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const ids = cols.map((c) => c.id);
  const { data: cps } = ids.length ? await supabase.from("collection_papers").select("collection_id, paper_id").in("collection_id", ids).eq("status", "kept").not("paper_id", "is", null) : { data: [] };
  const usage = (cps ?? []) as { collection_id: string; paper_id: string }[];
  const paperIds = [...new Set(usage.map((u) => u.paper_id))].slice(0, MAX_PAPERS);
  const keep = new Set(paperIds);

  const [{ data: papers }, { data: links }, { data: similar }] = paperIds.length
    ? await Promise.all([
        supabase.from("papers").select("id, title, year").in("id", paperIds),
        supabase.from("paper_links").select("source_id, target_id, kind, weight").in("source_id", paperIds).eq("kind", "cites"),
        supabase.rpc("similar_paper_pairs", { p_ids: paperIds, p_threshold: 0.75 }),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  const uses = new Map<string, number>();
  for (const u of usage) if (keep.has(u.paper_id)) uses.set(u.paper_id, (uses.get(u.paper_id) ?? 0) + 1);

  for (const c of cols) {
    const s = Array.isArray(c.syntheses) ? c.syntheses[0] : c.syntheses;
    nodes.set(`s:${c.id}`, { id: `s:${c.id}`, kind: "synthesis", label: s?.title ?? c.topic, href: `/research/${c.id}`, year: new Date(c.created_at).getUTCFullYear(), size: 8 });
    for (const t of c.tags) {
      const tid = `t:${t}`;
      if (!nodes.has(tid)) nodes.set(tid, { id: tid, kind: "tag", label: `#${t}`, href: `/library?tag=${encodeURIComponent(t)}`, size: 3 });
      else nodes.get(tid)!.size += 0.5;
      edges.push({ source: `s:${c.id}`, target: tid, kind: "tagged", weight: 1 });
    }
  }
  for (const p of (papers ?? []) as { id: string; title: string; year: number | null }[]) {
    nodes.set(`p:${p.id}`, { id: `p:${p.id}`, kind: "paper", label: p.title, href: `/papers/${p.id}`, year: p.year, size: 2 + Math.min(4, (uses.get(p.id) ?? 1) - 1) });
  }
  for (const u of usage) if (nodes.has(`p:${u.paper_id}`)) edges.push({ source: `s:${u.collection_id}`, target: `p:${u.paper_id}`, kind: "uses", weight: 1 });

  const seen = new Set<string>();
  const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (const l of (links ?? []) as { source_id: string; target_id: string; weight: number | null }[]) {
    if (!keep.has(l.target_id) || l.source_id === l.target_id) continue;
    const k = pairKey(l.source_id, l.target_id);
    if (seen.has(k)) continue;
    seen.add(k);
    edges.push({ source: `p:${l.source_id}`, target: `p:${l.target_id}`, kind: "cites", weight: l.weight ?? 1 });
  }
  for (const s of (similar ?? []) as { source_id: string; target_id: string; similarity: number }[]) {
    const k = pairKey(s.source_id, s.target_id);
    if (seen.has(k)) continue;
    seen.add(k);
    edges.push({ source: `p:${s.source_id}`, target: `p:${s.target_id}`, kind: "similar", weight: s.similarity });
  }

  return json({ nodes: [...nodes.values()], edges, truncated: usage.length > 0 && new Set(usage.map((u) => u.paper_id)).size > MAX_PAPERS });
});
