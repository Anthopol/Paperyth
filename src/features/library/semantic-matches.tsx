"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { api } from "@/lib/browser/api";
import { embedTexts } from "@/lib/browser/embeddings";

type Match = { paperId: string; title: string; year: number | null; collectionId: string; topic: string; similarity: number };
type State = { query: string; status: "loading" | "done" | "error"; matches: Match[] };

/** "Close in meaning": embeds the search on this device and finds related papers in your sets. */
export function SemanticMatches({ query }: { query: string }) {
  const [state, setState] = useState<State | null>(null);

  useEffect(() => {
    if (query.length < 3) return;
    let live = true;
    const t = setTimeout(() => {
      setState({ query, status: "loading", matches: [] });
      embedTexts([query], { timeoutMs: 60_000 })
        .then(([embedding]) => api<{ matches: Match[] }>("/api/library/semantic", { body: { embedding } }))
        .then((r) => live && setState({ query, status: "done", matches: r.matches }))
        .catch(() => live && setState({ query, status: "error", matches: [] }));
    }, 500);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query]);

  if (query.length < 3 || !state || state.query !== query) return null;
  if (state.status === "error" || (state.status === "done" && !state.matches.length)) return null;
  return (
    <section aria-label="Papers close in meaning" className="rounded-lg border border-dashed p-4">
      <p className="kicker flex items-center gap-1.5">
        <Sparkles className="size-3.5" /> close in meaning {state.status === "loading" && <span className="meta normal-case">· thinking on your device…</span>}
      </p>
      {state.matches.length > 0 && (
        <ul className="mt-2 grid gap-x-6 gap-y-1.5 md:grid-cols-2">
          {state.matches.map((m) => (
            <li key={m.paperId} className="min-w-0 text-sm">
              <Link href={`/papers/${m.paperId}`} className="line-clamp-1 font-serif hover:underline">
                {m.title}
              </Link>
              <p className="meta truncate">
                {m.year ?? "n.d."} · in “{m.topic}” · {Math.round(m.similarity * 100)}%
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
