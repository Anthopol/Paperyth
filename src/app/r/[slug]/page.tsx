import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DocView } from "@/features/sharing/doc-view";
import { Contents, ReadingOptions, ReadingProgress } from "@/features/reading/reading-tools";
import { readingMinutes } from "@/features/reading/reading-time";
import { PublicAudio } from "@/features/sharing/public-audio";
import { OwnerBar } from "@/features/sharing/owner-bar";
import { ReadAloud } from "@/features/audio/read-aloud";
import { PublicPdfButton } from "@/features/pdf/pdf-dialog";
import type { PdfInput } from "@/features/pdf/synthesis-pdf";
import { citeName } from "@/lib/research/format";
import { description, loadPublic, publicAudioUrl } from "@/features/sharing/load-public";
import { authorLine } from "@/lib/research/format";
import { env } from "@/lib/env";
import type { PublicSynthesis } from "@/lib/sharing/public";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const p = await loadPublic(slug);
  if (!p) return { title: "Not found", robots: { index: false } };
  const url = `${env.appUrl()}/r/${p.slug}`;
  const desc = description(p);
  return {
    title: p.title,
    description: desc,
    alternates: { canonical: url },
    authors: [{ name: p.author }],
    openGraph: {
      type: "article",
      url,
      title: p.title,
      description: desc,
      siteName: "Paperyth",
      publishedTime: p.publishedAt ?? undefined,
      modifiedTime: p.updatedAt ?? undefined,
      authors: [p.author],
      tags: p.tags,
    },
    twitter: { card: "summary_large_image", title: p.title, description: desc },
  };
}

function Commentary({ p }: { p: PublicSynthesis }) {
  if (!p.commentary) return null;
  return (
    <section
      aria-label="Researcher's commentary"
      className="bg-muted/30 rounded-lg border border-dashed px-4 py-4 md:px-6"
    >
      <h2 className="kicker mb-2">Researcher&apos;s commentary</h2>
      <DocView doc={p.commentary} />
    </section>
  );
}

export default async function PublicSynthesisPage({ params }: Props) {
  const { slug } = await params;
  const p = await loadPublic(slug);
  if (!p) notFound();
  const audio = p.audio ? await publicAudioUrl(p.audio.storagePath) : null;
  const cited = new Set<string>();
  JSON.stringify(p.doc).replace(/"alias":"(P\d+)"/g, (_, a: string) => (cited.add(a), ""));
  const refs = [...p.references].sort((a, b) =>
    (a.authors[0]?.name ?? a.title).localeCompare(b.authors[0]?.name ?? b.title),
  );
  const used = refs.filter((r) => cited.has(r.alias));
  const rest = refs.filter((r) => !cited.has(r.alias));
  const pdf: PdfInput | null = p.download
    ? {
        title: p.title,
        author: p.author,
        date: new Date(p.updatedAt ?? p.publishedAt ?? 0).toLocaleDateString("en", {
          year: "numeric",
          month: "long",
          day: "numeric",
        }),
        topic: p.topic,
        yearFrom: p.yearFrom,
        yearTo: p.yearTo,
        level: p.level,
        doc: p.doc,
        commentary: p.commentary,
        commentaryPosition: p.commentaryPosition,
        references: p.references.map((r) => ({
          alias: r.alias,
          label: `${citeName(r.authors)} (${r.year ?? "n.d."})`,
          title: r.title,
          authors: r.authors,
          year: r.year,
          venue: r.venue,
          doi: r.doi,
          url: r.url,
          abstractOnly: r.abstractOnly,
          uploaded: r.uploaded,
        })),
      }
    : null;
  const date = p.publishedAt
    ? new Date(p.publishedAt).toLocaleDateString("en", {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : null;

  const refItem = (r: PublicSynthesis["references"][number]) => (
    <li
      key={r.alias}
      id={`ref-${r.alias}`}
      className="target:bg-cite/10 scroll-mt-6 pl-6 -indent-6 font-serif text-[15px] leading-snug [overflow-wrap:anywhere]"
    >
      {authorLine(r.authors, 6)} ({r.year ?? "n.d."}).{" "}
      {r.url ? (
        <a
          href={r.url}
          target="_blank"
          rel="noopener noreferrer"
          className="italic underline-offset-2 hover:underline"
        >
          {r.title}
        </a>
      ) : (
        <span className="italic">{r.title}</span>
      )}
      {r.venue ? <span className="text-muted-foreground">. {r.venue}</span> : null}
      {r.doi ? <span className="meta ml-1">doi:{r.doi}</span> : null}
      {r.abstractOnly && <span className="meta text-warn ml-1">· abstract only</span>}
      {r.uploaded && (
        <span className="meta ml-1">· the researcher&apos;s own document (not public)</span>
      )}
    </li>
  );

  return (
    <div className="bg-background min-h-dvh overflow-x-clip">
      <ReadingProgress targetId="main" />
      <OwnerBar slug={p.slug} />
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
          <Link href="/" className="font-mono text-sm tracking-tight">
            paperyth<span className="text-cite">.</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="meta hidden sm:inline">public synthesis</span>
            <ReadingOptions />
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 xl:grid xl:grid-cols-[200px_minmax(0,1fr)] xl:gap-14">
        <aside className="hidden xl:block">
          <div className="sticky top-6 max-h-[calc(100dvh-3rem)] overflow-y-auto py-14">
            <Contents rootId="main" variant="rail" />
          </div>
        </aside>
        <article id="main" className="mx-auto w-full max-w-[44rem] space-y-8 py-8 md:py-12 xl:mx-0">
          <header className="space-y-3">
            <p className="kicker flex flex-wrap gap-x-3">
              <span>{p.level}</span>
              {p.yearFrom || p.yearTo ? (
                <span>{`${p.yearFrom ?? "…"}–${p.yearTo ?? "…"}`}</span>
              ) : null}
              <span>{p.references.length} papers</span>
              {p.wordCount ? <span>{p.wordCount.toLocaleString()} words</span> : null}
              {readingMinutes(p.wordCount) ? (
                <span>~{readingMinutes(p.wordCount)} min read</span>
              ) : null}
            </p>
            <h1 className="font-serif text-3xl leading-tight text-balance [overflow-wrap:anywhere] md:text-5xl">
              {p.title}
            </h1>
            <p className="text-muted-foreground font-serif">
              by {p.author}
              {date ? ` · ${date}` : ""}
            </p>
            {p.tags.length > 0 && (
              <p className="text-muted-foreground flex flex-wrap gap-2 font-mono text-xs">
                {p.tags.map((t) => `#${t}`).join("  ")}
              </p>
            )}
            {(p.listen || pdf) && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {p.listen && (
                  <ReadAloud
                    ownerType="synthesis"
                    ownerId={p.id}
                    title={p.title}
                    visitor={{ narration: p.narration, podcast: p.podcast }}
                    buttonVariant="default"
                  />
                )}
                {pdf && <PublicPdfButton input={pdf} />}
                {p.listen && (
                  <span className="meta">
                    listening is voiced on your device · first time downloads ~90 MB
                  </span>
                )}
              </div>
            )}
          </header>

          <Contents rootId="main" variant="collapsible" className="xl:hidden" />
          {audio && p.audio && (
            <PublicAudio src={audio} chapters={p.audio.chapters} mode={p.audio.mode} />
          )}
          {p.commentaryPosition === "top" && <Commentary p={p} />}
          <DocView doc={p.doc} />
          {p.commentaryPosition === "bottom" && <Commentary p={p} />}

          <section aria-labelledby="refs" className="space-y-3 border-t pt-6">
            <h2 id="refs" className="kicker">
              References · {used.length}
            </h2>
            <ol className="space-y-2.5">{used.map(refItem)}</ol>
            {rest.length > 0 && (
              <>
                <h3 className="kicker pt-3">Also consulted · {rest.length}</h3>
                <ul className="space-y-2.5">{rest.map(refItem)}</ul>
              </>
            )}
            <p className="meta pt-2">
              Citations marked “abs” were read from the abstract only. Every citation points to a
              real paper in this list.
            </p>
          </section>
        </article>
      </div>
      <footer className="border-t">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-6">
          <p className="meta">
            Made with{" "}
            <Link href="/" className="text-foreground underline-offset-2 hover:underline">
              Paperyth
            </Link>{" "}
            — cited syntheses of real research papers.
          </p>
          <Link href="/sign-in" className="meta hover:text-foreground">
            make your own →
          </Link>
        </div>
      </footer>
    </div>
  );
}
