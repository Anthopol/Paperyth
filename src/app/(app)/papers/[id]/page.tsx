import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { PaperNote } from "@/lib/llm/prompts/note";
import { authorLine } from "@/lib/research/format";
import { NoteBrief, noteToText } from "@/features/papers/note-brief";
import { GenerateBrief } from "@/features/papers/generate-brief";
import { SourceBadge } from "@/features/papers/badges";
import { ReadAloud } from "@/features/audio/read-aloud";

type Paper = {
  id: string;
  openalex_id: string | null;
  doi: string | null;
  title: string;
  authors: { name: string }[];
  year: number | null;
  venue: string | null;
  abstract: string | null;
  cited_by_count: number;
  oa_url: string | null;
  core_id: string | null;
  has_fulltext: boolean;
};

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id)) return { title: "Paper" };
  const supabase = await createClient();
  const { data } = await supabase.from("papers").select("title").eq("id", id).maybeSingle();
  return { title: (data as { title?: string } | null)?.title ?? "Paper" };
}

export default async function PaperPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase
    .from("papers")
    .select("id, openalex_id, doi, title, authors, year, venue, abstract, cited_by_count, oa_url, core_id, has_fulltext")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const paper = data as Paper;

  const [{ data: noteRow }, { data: out }, { data: inn }, { data: cited }] = await Promise.all([
    supabase.from("paper_notes").select("note").eq("paper_id", id).maybeSingle(),
    supabase.from("paper_links").select("target_id, kind, weight").eq("source_id", id).limit(40),
    supabase.from("paper_links").select("source_id, kind, weight").eq("target_id", id).limit(40),
    supabase.from("collection_papers").select("alias, collection_id, collections(id, topic, syntheses(title))").eq("paper_id", id).eq("status", "kept"),
  ]);
  const note = (noteRow as { note: PaperNote } | null)?.note ?? null;

  const links = [
    ...((out ?? []) as { target_id: string; kind: string }[]).map((l) => ({ id: l.target_id, rel: l.kind === "cites" ? "cites" : "similar" })),
    ...((inn ?? []) as { source_id: string; kind: string }[]).map((l) => ({ id: l.source_id, rel: l.kind === "cites" ? "cited by" : "similar" })),
  ];
  const ids = [...new Set(links.map((l) => l.id))];
  const { data: relPapers } = ids.length ? await supabase.from("papers").select("id, title, year, authors").in("id", ids) : { data: [] };
  const relMap = new Map(((relPapers ?? []) as { id: string; title: string; year: number | null; authors: { name: string }[] }[]).map((p) => [p.id, p]));

  type CitedRow = { alias: string; collection_id: string; collections: { id: string; topic: string; syntheses: { title: string | null }[] | { title: string | null } | null } | null };
  const citedIn = ((cited ?? []) as unknown as CitedRow[]).map((r) => {
    const syn = r.collections?.syntheses;
    const title = (Array.isArray(syn) ? syn[0]?.title : syn?.title) ?? r.collections?.topic ?? "Research";
    return { id: r.collection_id, title, alias: r.alias };
  });

  const doiUrl = paper.doi ? `https://doi.org/${paper.doi}` : null;
  const original = paper.oa_url ?? doiUrl ?? (paper.openalex_id ? `https://openalex.org/${paper.openalex_id}` : null);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <p className="kicker">paper</p>
      <h1 className="mt-1 font-serif text-2xl leading-snug md:text-3xl">{paper.title}</h1>
      <p className="mt-2 font-serif text-muted-foreground">{authorLine(paper.authors, 6)}</p>
      <dl className="meta mt-3 flex flex-wrap gap-x-4 gap-y-1">
        <div>
          <dt className="inline">year </dt>
          <dd className="inline text-foreground">{paper.year ?? "n.d."}</dd>
        </div>
        {paper.venue && (
          <div>
            <dt className="inline">venue </dt>
            <dd className="inline text-foreground">{paper.venue}</dd>
          </div>
        )}
        <div>
          <dt className="inline">cited by </dt>
          <dd className="inline text-foreground">{paper.cited_by_count}</dd>
        </div>
        {paper.doi && (
          <div>
            <dt className="inline">doi </dt>
            <dd className="inline text-foreground">{paper.doi}</dd>
          </div>
        )}
        {paper.openalex_id && (
          <div>
            <dt className="inline">openalex </dt>
            <dd className="inline text-foreground">{paper.openalex_id}</dd>
          </div>
        )}
      </dl>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <SourceBadge kind={paper.has_fulltext ? "fulltext" : "abstract"} />
        {original && (
          <a href={original} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs underline underline-offset-2">
            {paper.oa_url ? "open the PDF / original" : "open the original"} <ExternalLink className="size-3" />
          </a>
        )}
      </div>

      {note && (
        <div className="mt-6">
          <ReadAloud ownerType="paper" ownerId={paper.id} title={paper.title} text={noteToText(paper.title, note)} />
        </div>
      )}

      <div className="mt-8 border-t pt-6">
        <h2 className="mb-4 font-serif text-xl">Brief</h2>
        {note ? <NoteBrief note={note} /> : <GenerateBrief paperId={paper.id} />}
      </div>

      {paper.abstract && (
        <details className="mt-8 border-t pt-4">
          <summary className="kicker cursor-pointer">abstract</summary>
          <p className="mt-3 font-serif leading-relaxed text-muted-foreground">{paper.abstract}</p>
        </details>
      )}

      <div className="mt-8 grid gap-8 border-t pt-6 md:grid-cols-2">
        <section>
          <h2 className="kicker mb-2">linked papers</h2>
          {links.length === 0 ? (
            <p className="text-sm text-muted-foreground">No links yet.</p>
          ) : (
            <ul className="space-y-2">
              {links
                .filter((l) => relMap.has(l.id))
                .map((l) => {
                  const p = relMap.get(l.id)!;
                  return (
                    <li key={`${l.rel}-${l.id}`}>
                      <span className="meta mr-1">{l.rel}</span>
                      <Link href={`/papers/${p.id}`} className="font-serif hover:underline">
                        {p.title}
                      </Link>
                      <span className="meta"> · {p.year ?? "n.d."}</span>
                    </li>
                  );
                })}
            </ul>
          )}
        </section>
        <section>
          <h2 className="kicker mb-2">cited in your syntheses</h2>
          {citedIn.length === 0 ? (
            <p className="text-sm text-muted-foreground">Not in any of your syntheses yet.</p>
          ) : (
            <ul className="space-y-2">
              {citedIn.map((c) => (
                <li key={c.id}>
                  <Link href={`/research/${c.id}`} className="font-serif hover:underline">
                    {c.title}
                  </Link>
                  <span className="meta"> · as {c.alias}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
