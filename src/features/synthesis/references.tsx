import Link from "next/link";
import { SourceBadge, authorLine } from "@/features/papers/badges";
import type { Reference } from "./types";

/** References: papers cited in the text, then the rest of the collection as "also consulted". */
export function References({ references, cited }: { references: Reference[]; cited: Set<string> }) {
  const sort = (a: Reference, b: Reference) =>
    a.surname.localeCompare(b.surname) || (a.year ?? 0) - (b.year ?? 0);
  const used = references.filter((r) => cited.has(r.alias)).sort(sort);
  const rest = references.filter((r) => !cited.has(r.alias)).sort(sort);
  const item = (r: Reference) => (
    <li
      key={r.alias}
      id={`ref-${r.alias}`}
      className="target:bg-cite/10 scroll-mt-6 space-y-1 border-b border-dashed pb-3 last:border-0"
    >
      <p className="pl-6 -indent-6 font-serif text-[15px] leading-snug">
        <span>{authorLine(r.authors, 6)}</span> <span className="meta">({r.year ?? "n.d."})</span>.{" "}
        <Link
          href={r.paperId ? `/papers/${r.paperId}` : `/documents/${r.documentId}`}
          className="italic underline-offset-2 hover:underline"
        >
          {r.title}
        </Link>
        {r.venue ? <span className="text-muted-foreground">. {r.venue}</span> : null}
      </p>
      <div className="flex flex-wrap items-center gap-2 pl-6">
        <SourceBadge
          kind={
            r.basis === "uploaded document"
              ? "uploaded"
              : r.basis === "full text"
                ? "fulltext"
                : "abstract"
          }
        />
        {r.doi && (
          <a
            href={`https://doi.org/${r.doi}`}
            target="_blank"
            rel="noreferrer"
            className="meta hover:underline"
          >
            doi:{r.doi}
          </a>
        )}
        {r.oaUrl && (
          <a href={r.oaUrl} target="_blank" rel="noreferrer" className="meta hover:underline">
            open access ↗
          </a>
        )}
      </div>
    </li>
  );
  return (
    <section aria-labelledby="refs" className="space-y-4">
      <h2 id="refs" className="kicker">
        References · {used.length}
      </h2>
      <ol className="space-y-3">{used.map(item)}</ol>
      {rest.length > 0 && (
        <>
          <h3 className="kicker pt-2">Also consulted · {rest.length}</h3>
          <ul className="space-y-3">{rest.map(item)}</ul>
        </>
      )}
    </section>
  );
}
