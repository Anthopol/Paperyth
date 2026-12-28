"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { FileUp, Loader2, Lock, PenLine, Plus, RotateCcw, Search, X } from "lucide-react";
import { useEntitlements } from "@/lib/browser/use-entitlements";
import { NOT_ON_PLAN } from "@/lib/plan-access";
import { toast } from "sonner";
import { toastError } from "@/lib/browser/upgrade";
import { api } from "@/lib/browser/api";
import { extractPdfText } from "@/lib/browser/pdf";
import { embedTexts } from "@/lib/browser/embeddings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { BusyLabel } from "@/components/busy-label";
import { authorLine, SourceBadge } from "@/features/papers/badges";
import type { CollectionPaper, ResearchState } from "./types";

import { useAction } from "@/lib/browser/use-action";
type SearchResult = {
  id: string;
  title: string;
  authors: { name: string }[];
  year: number | null;
  venue: string | null;
  cited_by_count: number;
  has_fulltext: boolean;
  abstract: string;
  inCollection: string | null;
};

function PaperCard({ p, onToggle, busy }: { p: CollectionPaper; onToggle: () => void; busy: boolean }) {
  const removed = p.status === "removed";
  const paper = p.papers;
  const doc = p.user_documents;
  return (
    <article className={cn("group relative flex flex-col gap-2 rounded-lg border bg-card p-3.5 transition-opacity", removed && "opacity-50")}>
      <div className="flex items-start gap-2">
        <span className="meta mt-0.5 shrink-0 rounded border px-1">{p.alias}</span>
        <div className="min-w-0 flex-1">
          <h3 className="font-serif text-[15px] leading-snug">
            {paper ? (
              <Link href={`/papers/${paper.id}`} className="hover:underline" target="_blank">
                {paper.title}
              </Link>
            ) : (
              doc?.title
            )}
          </h3>
          <p className="meta mt-1 truncate">
            {paper ? authorLine(paper.authors) : (doc?.authors ?? "You")} · {paper?.year ?? doc?.year ?? "n.d."}
            {paper?.venue && <> · {paper.venue}</>}
            {paper && <> · {paper.cited_by_count} cites</>}
          </p>
        </div>
        <Button size="icon-sm" variant={removed ? "outline" : "ghost"} aria-label={removed ? `Restore ${p.alias}` : `Remove ${p.alias}`} onClick={onToggle} disabled={busy}>
          {removed ? <RotateCcw /> : <X />}
        </Button>
      </div>
      <div className="flex flex-wrap gap-1">
        {p.document_id ? <SourceBadge kind="uploaded" /> : p.is_abstract_only ? <SourceBadge kind="abstract" /> : <SourceBadge kind="fulltext" />}
        {p.is_cornerstone && <SourceBadge kind="cornerstone" />}
      </div>
      {p.reason && <p className="text-xs leading-relaxed text-muted-foreground">{p.reason}</p>}
    </article>
  );
}

export function CurateBoard({ state, onChanged, onWrite, writing = false }: { state: ResearchState; onChanged: () => Promise<unknown>; onWrite: () => Promise<void> | void; writing?: boolean }) {
  const id = state.collection.id;
  const [busy, setBusy] = useState<string | null>(null);
  const ent = useEntitlements();
  const uploadsOff = ent !== null && ent.uploads_per_month === 0;
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [upload, setUpload] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "fulltext" | "abstract" | "removed">("all");

  const papers = state.papers;
  const active = papers.filter((p) => p.status !== "removed");
  const shown = useMemo(
    () =>
      papers.filter((p) =>
        filter === "all" ? p.status !== "removed" : filter === "removed" ? p.status === "removed" : filter === "fulltext" ? p.status !== "removed" && !p.is_abstract_only : p.status !== "removed" && p.is_abstract_only,
      ),
    [papers, filter],
  );

  async function act(body: Record<string, unknown>, key: string) {
    setBusy(key);
    try {
      await api(`/api/research/${id}/papers`, { body });
      await onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(null);
    }
  }

  async function searchMore(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setSearching(true);
    try {
      const r = await api<{ results: SearchResult[] }>(`/api/research/${id}/search-more`, { body: { query } });
      setResults(r.results);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSearching(false);
    }
  }
  const searchMoreAction = useAction(searchMore);

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) return toast.error("Choose a PDF file");
    if (file.size > 40 * 1024 * 1024) return toast.error("That PDF is over 40 MB");
    try {
      setUpload("Reading the PDF on your device…");
      const pdf = await extractPdfText(file, (p, t) => setUpload(`Reading page ${p} of ${t}…`));
      if (pdf.text.length < 200) throw new Error("This PDF has almost no selectable text (is it a scan?)");
      let embedding: number[] | undefined;
      try {
        setUpload("Indexing on your device…");
        [embedding] = await embedTexts([`${pdf.title ?? file.name}. ${pdf.text.slice(0, 2000)}`]);
      } catch {
        embedding = undefined;
      }
      setUpload("Saving (text only, private to you)…");
      await api(`/api/research/${id}/papers`, {
        body: {
          action: "upload",
          title: pdf.title || file.name.replace(/\.pdf$/i, ""),
          authors: pdf.author,
          year: pdf.year,
          text: pdf.text,
          embedding,
        },
      });
      toast.success("Upload added to your set");
      await onChanged();
    } catch (err) {
      toastError(err);
    } finally {
      setUpload(null);
    }
  }

  const fulltext = active.filter((p) => !p.is_abstract_only).length;

  return (
    <section className="space-y-5" aria-label="Curate papers">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="kicker">curate</p>
          <h2 className="font-serif text-2xl">The proposed set</h2>
          <p className="meta mt-1">
            {active.length} papers · {fulltext} full text · {active.length - fulltext} abstract only · keep 3–30
          </p>
        </div>
        <Button
          size="lg"
          onClick={onWrite}
          pending={writing}
          disabled={active.length < 3 || busy !== null}
          busyContent={<BusyLabel words={["Locking in your papers", "Preparing the notes", "Starting the draft"]} />}
        >
          <PenLine /> Write synthesis
        </Button>
      </div>

      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter papers">
        {(["all", "fulltext", "abstract", "removed"] as const).map((f) => (
          <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)} className={cn("rounded border px-2 py-0.5 font-mono text-xs", filter === f ? "border-foreground" : "text-muted-foreground")}>
            {f === "fulltext" ? "full text" : f === "abstract" ? "abstract only" : f}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">Nothing in this view.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {shown.map((p) => (
            <PaperCard key={p.alias} p={p} busy={busy === p.alias} onToggle={() => act({ action: p.status === "removed" ? "restore" : "remove", alias: p.alias }, p.alias)} />
          ))}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border bg-card p-3.5">
          <p className="kicker mb-2">search for more</p>
          <form onSubmit={searchMoreAction.onSubmit} className="flex gap-2">
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. Oba Ovonramwen exile" />
            <Button type="submit" pending={searchMoreAction.pending} variant="outline" disabled={searching}>
              {searching ? <Loader2 className="animate-spin" /> : <Search />}
            </Button>
          </form>
          {results && (
            <ul className="mt-3 max-h-96 divide-y overflow-y-auto">
              {results.length === 0 && <li className="py-2 text-sm text-muted-foreground">No results.</li>}
              {results.map((r) => (
                <li key={r.id} className="flex items-start gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-serif text-sm leading-snug">{r.title}</p>
                    <p className="meta truncate">
                      {authorLine(r.authors, 2)} · {r.year ?? "n.d."} · {r.cited_by_count} cites
                    </p>
                    <SourceBadge kind={r.has_fulltext ? "fulltext" : "abstract"} className="mt-1" />
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy !== null || r.inCollection === "kept" || r.inCollection === "proposed"}
                    onClick={async () => {
                      await act({ action: "add", paperId: r.id }, r.id);
                      setResults((rs) => rs?.map((x) => (x.id === r.id ? { ...x, inCollection: "kept" } : x)) ?? null);
                    }}
                  >
                    <Plus /> {r.inCollection === "kept" || r.inCollection === "proposed" ? "Added" : "Add"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-lg border bg-card p-3.5">
          <p className="kicker mb-2">upload your own pdf</p>
          <p className="mb-3 text-sm text-muted-foreground">
            Parsed on your device. Only the extracted text is saved, privately. Public pages show only its title.
          </p>
          <label
            className={cn(
              "flex items-center justify-center gap-2 rounded-md border border-dashed px-3 py-6 text-sm",
              uploadsOff ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-muted",
              upload && "pointer-events-none opacity-70",
            )}
          >
            {upload ? <Loader2 className="size-4 animate-spin" /> : uploadsOff ? <Lock className="size-4" /> : <FileUp className="size-4" />}
            {upload ?? (uploadsOff ? `PDF uploads · ${NOT_ON_PLAN.toLowerCase()}` : "Choose a PDF")}
            <input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={uploadsOff || Boolean(upload)} onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
        </div>
      </div>
    </section>
  );
}
