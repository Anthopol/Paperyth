import { json, withUser } from "@/lib/api";
import { libraryQuerySchema } from "@/lib/validation/library";

type Syn = { id: string; title: string; visibility: string; word_count: number | null; updated_at: string };
type Row = {
  id: string;
  topic: string;
  tags: string[];
  status: string;
  created_at: string;
  last_opened_at: string | null;
  syntheses: Syn | Syn[] | null;
};

/** Explorer-style list of the user's research, with search, tag filter and sorting. */
export const GET = withUser(async ({ req, supabase }) => {
  const sp = req.nextUrl.searchParams;
  const q = libraryQuerySchema.parse({ q: sp.get("q") || undefined, tag: sp.get("tag") || undefined, sort: sp.get("sort") || undefined, dir: sp.get("dir") || undefined });

  let query = supabase.from("collections").select("id, topic, tags, status, created_at, last_opened_at, syntheses(id, title, visibility, word_count, updated_at)").order("created_at", { ascending: false }).limit(500);
  if (q.tag) query = query.contains("tags", [q.tag.toLowerCase()]);
  const { data } = await query;
  const rows = (data ?? []) as Row[];

  const ids = rows.map((r) => r.id);
  const { data: cps } = ids.length ? await supabase.from("collection_papers").select("collection_id").in("collection_id", ids).eq("status", "kept") : { data: [] };
  const papers = new Map<string, number>();
  for (const c of (cps ?? []) as { collection_id: string }[]) papers.set(c.collection_id, (papers.get(c.collection_id) ?? 0) + 1);

  // search: synthesis text, titles, tags, notes and paper titles
  let hits: Map<string, { rank: number; headline: string | null }> | null = null;
  if (q.q) {
    const { data: found } = await supabase.rpc("search_library", { p_query: q.q });
    hits = new Map();
    for (const h of (found ?? []) as { collection_id: string; rank: number; headline: string | null }[]) {
      const prev = hits.get(h.collection_id);
      if (!prev || h.rank > prev.rank) hits.set(h.collection_id, { rank: h.rank, headline: h.headline });
    }
    const needle = q.q.toLowerCase();
    for (const r of rows) {
      const title = (Array.isArray(r.syntheses) ? r.syntheses[0] : r.syntheses)?.title ?? "";
      if (!hits.has(r.id) && (r.tags.some((t) => t.includes(needle)) || r.topic.toLowerCase().includes(needle) || title.toLowerCase().includes(needle))) {
        hits.set(r.id, { rank: 0.04, headline: null });
      }
    }
  }

  const tagCounts = new Map<string, number>();
  const items = rows
    .filter((r) => !hits || hits.has(r.id))
    .map((r) => {
      const s = Array.isArray(r.syntheses) ? r.syntheses[0] : r.syntheses;
      for (const t of r.tags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
      return {
        id: r.id,
        title: s?.title ?? r.topic,
        topic: r.topic,
        tags: r.tags,
        status: r.status,
        created_at: r.created_at,
        last_opened_at: r.last_opened_at,
        papers: papers.get(r.id) ?? 0,
        visibility: s?.visibility ?? "private",
        word_count: s?.word_count ?? null,
        rank: hits?.get(r.id)?.rank ?? null,
        headline: hits?.get(r.id)?.headline ?? null,
      };
    });

  const dir = q.dir === "asc" ? 1 : -1;
  const key = (i: (typeof items)[number]): string | number =>
    q.sort === "title" ? i.title.toLowerCase() : q.sort === "papers" ? i.papers : q.sort === "opened" ? (i.last_opened_at ?? "") : i.created_at;
  items.sort((a, b) => {
    if (q.q && a.rank !== b.rank && sp.get("sort") === null) return (b.rank ?? 0) - (a.rank ?? 0);
    const x = key(a);
    const y = key(b);
    return x < y ? -dir : x > y ? dir : 0;
  });

  return json({ items, tags: [...tagCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag, count]) => ({ tag, count })) });
});
