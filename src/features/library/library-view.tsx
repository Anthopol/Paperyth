"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, Globe, Lock, Plus, Search, TriangleAlert, X } from "lucide-react";
import { api } from "@/lib/browser/api";
import { headlineParts } from "@/lib/library/headline";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/utils";
import { TagEditor } from "./tag-editor";
import { SemanticMatches } from "./semantic-matches";

type Item = { id: string; title: string; topic: string; tags: string[]; status: string; created_at: string; last_opened_at: string | null; papers: number; visibility: string; word_count: number | null; headline: string | null };
type Data = { items: Item[]; tags: { tag: string; count: number }[] };
type Sort = "created" | "title" | "opened" | "papers";

const date = (s: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "—");
const STATUS: Record<string, string> = { draft: "draft", discovering: "finding papers", curating: "curating", writing: "writing", paused: "paused", error: "error" };

function SortHead({ s, cur, dir, onSort, children, className }: { s: Sort; cur: Sort; dir: string; onSort: (s: Sort) => void; children: React.ReactNode; className?: string }) {
  return (
    <th scope="col" className={cn("px-2 py-2 font-normal", className)} aria-sort={cur === s ? (dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => onSort(s)} className="kicker inline-flex items-center gap-1 hover:text-foreground">
        {children}
        {cur === s && (dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
      </button>
    </th>
  );
}

export function LibraryView({ semantic = false }: { semantic?: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const tag = params.get("tag") ?? "";
  const sort = (params.get("sort") as Sort) || "created";
  const dir = params.get("dir") === "asc" ? "asc" : "desc";
  const [q, setQ] = useState(params.get("q") ?? "");
  const [debounced, setDebounced] = useState(q);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    let live = true;
    const sp = new URLSearchParams();
    if (debounced) sp.set("q", debounced);
    if (tag) sp.set("tag", tag);
    if (params.get("sort")) sp.set("sort", sort);
    if (params.get("dir")) sp.set("dir", dir);
    api<Data>(`/api/library?${sp}`)
      .then((d) => live && (setData(d), setError(null)))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [debounced, tag, sort, dir, params, reload]);

  function setParam(k: string, v: string | null) {
    const sp = new URLSearchParams(params.toString());
    if (v) sp.set(k, v);
    else sp.delete(k);
    router.replace(`/library?${sp}`, { scroll: false });
  }
  function sortBy(s: Sort) {
    const sp = new URLSearchParams(params.toString());
    sp.set("sort", s);
    sp.set("dir", sort === s && dir === "desc" ? "asc" : "desc");
    router.replace(`/library?${sp}`, { scroll: false });
  }

  const suggestions = data?.tags.map((t) => t.tag) ?? [];
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 md:px-8 md:py-8">
      <PageHeader kicker="library" title="Your research">
        <Link href="/research/new" className={buttonVariants({ size: "sm" })}>
          <Plus /> New research
        </Link>
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search titles, text, tags, notes, papers…" className="pl-8" aria-label="Search your library" type="search" />
        </div>
        {tag && (
          <button type="button" onClick={() => setParam("tag", null)} className="inline-flex items-center gap-1 rounded-sm border border-cite/50 bg-cite/5 px-2 py-1 font-mono text-xs">
            #{tag} <X className="size-3" />
          </button>
        )}
      </div>
      {data && data.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Filter by tag">
          {data.tags.slice(0, 24).map((t) => (
            <button
              key={t.tag}
              type="button"
              onClick={() => setParam("tag", tag === t.tag ? null : t.tag)}
              className={cn("rounded-sm border px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground hover:text-foreground", tag === t.tag && "border-cite text-foreground")}
            >
              #{t.tag} <span className="opacity-60">{t.count}</span>
            </button>
          ))}
        </div>
      )}

      {semantic && <SemanticMatches query={debounced} />}

      {error && (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="size-4" /> {error}
        </p>
      )}
      {!data && !error && (
        <div className="space-y-2">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      )}
      {data && !data.items.length && (
        <div className="rounded-lg border border-dashed p-10 text-center">
          <p className="font-serif text-lg">{debounced || tag ? "Nothing matches." : "Nothing here yet."}</p>
          <p className="meta mt-1">{debounced || tag ? "Try another word or clear the tag." : "Start with a research idea; Paperyth finds the papers."}</p>
        </div>
      )}

      {data && data.items.length > 0 && (
        <>
          {/* desktop: explorer table */}
          <table className="hidden w-full border-collapse text-sm md:table">
            <thead className="border-b text-left">
              <tr>
                <SortHead cur={sort} dir={dir} onSort={sortBy} s="created" className="w-32">
                  date
                </SortHead>
                <SortHead cur={sort} dir={dir} onSort={sortBy} s="title">title</SortHead>
                <th scope="col" className="kicker px-2 py-2 font-normal">
                  tags
                </th>
                <SortHead cur={sort} dir={dir} onSort={sortBy} s="papers" className="w-20 text-right">
                  papers
                </SortHead>
                <th scope="col" className="kicker w-16 px-2 py-2 font-normal">
                  vis
                </th>
                <SortHead cur={sort} dir={dir} onSort={sortBy} s="opened" className="w-32">
                  opened
                </SortHead>
              </tr>
            </thead>
            <tbody>
              {data.items.map((i) => (
                <tr key={i.id} className="group border-b border-dashed align-top hover:bg-muted/40">
                  <td className="meta px-2 py-2.5 whitespace-nowrap">{date(i.created_at)}</td>
                  <td className="px-2 py-2.5">
                    <Link href={`/research/${i.id}`} className="font-serif text-[15px] leading-snug hover:underline">
                      {i.title}
                    </Link>
                    {STATUS[i.status] && <span className="meta ml-2 text-warn">{STATUS[i.status]}</span>}
                    {i.headline && (
                      <p className="mt-0.5 line-clamp-2 font-serif text-xs text-muted-foreground">
                        {headlineParts(i.headline).map((p, k) => (p.hit ? <mark key={k} className="bg-cite/20 text-foreground">{p.text}</mark> : <span key={k}>{p.text}</span>))}
                      </p>
                    )}
                  </td>
                  <td className="px-2 py-2.5">
                    <div className="flex flex-wrap items-center gap-1">
                      {i.tags.map((t) => (
                        <button key={t} type="button" onClick={() => setParam("tag", t)} className="font-mono text-[11px] text-muted-foreground hover:text-foreground">
                          #{t}
                        </button>
                      ))}
                      <span className="opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        <TagEditor collectionId={i.id} tags={i.tags} suggestions={suggestions} onSaved={() => setReload((r) => r + 1)} />
                      </span>
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-xs">{i.papers}</td>
                  <td className="px-2 py-2.5">{i.visibility === "public" ? <Globe className="size-3.5 text-ok" aria-label="public" /> : <Lock className="size-3.5 text-muted-foreground" aria-label="private" />}</td>
                  <td className="meta px-2 py-2.5 whitespace-nowrap">{date(i.last_opened_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* phone: cards */}
          <ul className="space-y-2 md:hidden">
            {data.items.map((i) => (
              <li key={i.id} className="rounded-md border p-3">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/research/${i.id}`} className="font-serif leading-snug">
                    {i.title}
                  </Link>
                  <TagEditor collectionId={i.id} tags={i.tags} suggestions={suggestions} onSaved={() => setReload((r) => r + 1)} />
                </div>
                {i.headline && (
                  <p className="mt-1 line-clamp-2 font-serif text-xs text-muted-foreground">
                    {headlineParts(i.headline).map((p, k) => (p.hit ? <mark key={k} className="bg-cite/20 text-foreground">{p.text}</mark> : <span key={k}>{p.text}</span>))}
                  </p>
                )}
                <p className="meta mt-1.5 flex flex-wrap gap-x-2">
                  <span>{date(i.created_at)}</span>
                  <span>{i.papers} papers</span>
                  <span>{i.visibility}</span>
                  {STATUS[i.status] && <span className="text-warn">{STATUS[i.status]}</span>}
                  {i.tags.map((t) => (
                    <span key={t}>#{t}</span>
                  ))}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
