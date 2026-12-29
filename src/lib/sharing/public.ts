import type { AliasInfo, JSONNode } from "@/lib/citations/render";
import { sanitizeDoc } from "@/lib/synthesis/doc-guard";
import { citeName } from "@/lib/research/format";
import {
  docToChapters,
  hashOf,
  type Chapter,
  type Segment,
  type SpokenSource,
} from "@/lib/audio/narration";

/** What the public page may show. Everything else in the RPC payload is dropped here too (defence in depth). */
export type PublicReference = {
  alias: string;
  title: string;
  authors: { name: string }[];
  year: number | null;
  venue: string | null;
  doi: string | null;
  url: string | null;
  abstractOnly: boolean;
  uploaded: boolean;
};

export type PublicSynthesis = {
  id: string;
  slug: string;
  title: string;
  doc: JSONNode;
  commentary: JSONNode | null;
  commentaryPosition: "top" | "bottom";
  wordCount: number;
  publishedAt: string | null;
  updatedAt: string | null;
  topic: string;
  level: string;
  yearFrom: number | null;
  yearTo: number | null;
  tags: string[];
  author: string;
  references: PublicReference[];
  audio: {
    storagePath: string;
    chapters: { heading: string; start: number }[];
    mode: string;
    durationS: number | null;
  } | null;
  /** The author lets visitors listen (voiced on the visitor's device) / download a PDF. */
  listen: boolean;
  download: boolean;
  /** Narrator script, built from the text without AI. */
  narration: { version: string; chapters: Chapter[] };
  /** The author's podcast script, only if complete and made for this exact text. */
  podcast: Segment[][] | null;
};

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : null);
const num = (v: unknown) => (typeof v === "number" ? v : null);

export function toPublic(raw: Raw | null): PublicSynthesis | null {
  if (!raw || typeof raw !== "object" || !raw.slug || !raw.doc) return null;
  const refs = (Array.isArray(raw.references) ? raw.references : []) as Raw[];
  const references: PublicReference[] = refs.map((r) => {
    const uploaded = Boolean(r.is_uploaded);
    const doi = uploaded ? null : str(r.doi);
    return {
      alias: String(r.alias),
      title: str(r.title) ?? "Untitled",
      authors: Array.isArray(r.authors)
        ? (r.authors as { name?: unknown }[])
            .map((a) => ({ name: String(a?.name ?? "") }))
            .filter((a) => a.name)
        : [],
      year: num(r.year),
      venue: uploaded ? null : str(r.venue),
      doi,
      url: uploaded
        ? null
        : (str(r.oa_url) ??
          (doi
            ? `https://doi.org/${doi}`
            : r.openalex_id
              ? `https://openalex.org/${String(r.openalex_id)}`
              : null)),
      abstractOnly: Boolean(r.is_abstract_only),
      uploaded,
    };
  });
  const aliases = new Map<string, AliasInfo>(
    references.map((r) => {
      const name = citeName(r.authors);
      return [
        r.alias,
        {
          alias: r.alias,
          paperId: null,
          documentId: null,
          label: `${name} (${r.year ?? "n.d."})`,
          surname: name,
          year: r.year,
          abstractOnly: r.abstractOnly,
          uploaded: r.uploaded,
        },
      ];
    }),
  );
  const audio = raw.audio as Raw | null;
  const spoken = new Map<string, SpokenSource>(
    [...aliases].map(([a, x]) => [a, { surname: x.surname, year: x.year }]),
  );
  const doc = sanitizeDoc(raw.doc as JSONNode, aliases).doc;
  const commentary = raw.commentary ? sanitizeDoc(raw.commentary as JSONNode, new Map()).doc : null;
  const commentaryPosition: "top" | "bottom" =
    raw.commentary_position === "bottom" ? "bottom" : "top";
  const title = str(raw.title) ?? "Untitled synthesis";
  const chapters = docToChapters(doc, spoken, { title, commentary, commentaryPosition });
  // Same version the owner's player uses (from the stored, unsanitised values), so the cached podcast matches.
  const version = hashOf([raw.title, raw.doc, raw.commentary, raw.commentary_position]);
  const pod = raw.podcast as { version?: unknown; chapters?: unknown } | null;
  const podChapters =
    pod && pod.version === version && Array.isArray(pod.chapters)
      ? (pod.chapters as unknown[])
      : null;
  const podcast =
    podChapters &&
    podChapters.length === chapters.length &&
    podChapters.every((c) => Array.isArray(c) && c.length > 0)
      ? (podChapters as Segment[][]).map((c) =>
          c
            .filter(
              (x) => x && (x.speaker === "A" || x.speaker === "B") && typeof x.text === "string",
            )
            .map((x) => ({ speaker: x.speaker, text: x.text })),
        )
      : null;
  const author = (raw.author ?? {}) as Raw;
  return {
    id: String(raw.id),
    slug: String(raw.slug),
    title,
    // citations can only point at the listed references
    doc,
    commentary,
    commentaryPosition,
    wordCount: num(raw.word_count) ?? 0,
    publishedAt: str(raw.published_at),
    updatedAt: str(raw.updated_at),
    topic: str(raw.topic) ?? "",
    level: str(raw.level) ?? "professional",
    yearFrom: num(raw.year_from),
    yearTo: num(raw.year_to),
    tags: Array.isArray(raw.tags) ? (raw.tags as unknown[]).map(String) : [],
    author:
      str(author.display_name) ??
      (str(author.username) ? `@${String(author.username)}` : "A Paperyth researcher"),
    references,
    // Missing (database not migrated yet) means on.
    listen: raw.listen !== false,
    download: raw.download !== false,
    narration: { version, chapters },
    podcast,
    audio:
      audio && str(audio.storage_path)
        ? {
            storagePath: String(audio.storage_path),
            chapters: (audio.chapters as { heading: string; start: number }[]) ?? [],
            mode: String(audio.mode ?? "narrator"),
            durationS: num(audio.duration_s),
          }
        : null,
  };
}
