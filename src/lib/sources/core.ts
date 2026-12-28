import { env } from "@/lib/env";
import { getJson, type Sleep } from "./http";
import { normaliseDoi } from "./openalex";
import type { PaperRecord, PaperSource, SearchFilters } from "./types";

const BASE = "https://api.core.ac.uk/v3";
export const FULLTEXT_MAX = 60_000;

type CoreWork = {
  id: number | string;
  doi?: string | null;
  title?: string | null;
  authors?: { name?: string | null }[];
  yearPublished?: number | null;
  publisher?: string | null;
  journals?: { title?: string | null }[];
  abstract?: string | null;
  fullText?: string | null;
  downloadUrl?: string | null;
  citationCount?: number | null;
};
type CoreList = { totalHits?: number; results: CoreWork[] };

/** Cleans extracted full text and trims it to the stored maximum. */
export function trimFulltext(t: string | null | undefined): string | null {
  if (!t) return null;
  const clean = t.replace(/\u0000/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (clean.length < 1500) return null; // too short to be a real full text
  return clean.slice(0, FULLTEXT_MAX);
}

export function mapCore(w: CoreWork): PaperRecord {
  const fulltext = trimFulltext(w.fullText);
  return {
    openalexId: null,
    doi: normaliseDoi(w.doi),
    title: (w.title ?? "Untitled").trim(),
    authors: (w.authors ?? []).map((a) => ({ name: a.name ?? "Unknown" })).slice(0, 25),
    year: w.yearPublished ?? null,
    venue: w.journals?.[0]?.title ?? w.publisher ?? null,
    abstract: w.abstract ?? null,
    citedByCount: w.citationCount ?? 0,
    referencedWorks: [],
    oaUrl: w.downloadUrl ?? null,
    coreId: String(w.id),
    hasFulltext: Boolean(fulltext),
    fulltext,
    source: "core",
  };
}

function yearQuery(f?: SearchFilters) {
  const q: string[] = [];
  if (f?.yearFrom) q.push(`yearPublished>=${f.yearFrom}`);
  if (f?.yearTo) q.push(`yearPublished<=${f.yearTo}`);
  return q;
}

export function core(opts: { apiKey?: string; sleep?: Sleep } = {}): PaperSource & {
  fullTextByDois(dois: string[]): Promise<Map<string, PaperRecord>>;
} {
  const key = opts.apiKey ?? env.coreKey();
  const headers: Record<string, string> = key ? { authorization: `Bearer ${key}` } : {};
  const get = (q: string, limit: number) =>
    getJson<CoreList>(`${BASE}/search/works?${new URLSearchParams({ q, limit: String(limit) })}`, {
      headers,
      sleep: opts.sleep,
      retries: 2,
      timeoutMs: 25_000,
    });
  return {
    id: "core",
    async search(query, filters) {
      // CORE's search no longer supports a full-text filter (it now fails the whole query), so
      // keep the papers that have a PDF to read; their text is extracted when notes are written.
      const q = [`(${query})`, ...yearQuery(filters)].join(" AND ");
      const data = await get(q, Math.min(filters?.perPage ?? 30, 100));
      return data.results.filter((w) => w.downloadUrl || w.fullText).map(mapCore);
    },
    async getByIds(ids) {
      if (!ids.length) return [];
      const data = await get(ids.map((id) => `id:${id}`).join(" OR "), ids.length);
      return data.results.map(mapCore);
    },
    /** Looks up many DOIs in batched queries; returns records with full text or a PDF link, keyed by lowercase DOI. */
    async fullTextByDois(dois) {
      const found = new Map<string, PaperRecord>();
      const unique = [...new Set(dois.map((d) => d.toLowerCase()))];
      for (let i = 0; i < unique.length; i += 20) {
        const batch = unique.slice(i, i + 20);
        const q = batch.map((d) => `doi:"${d}"`).join(" OR ");
        try {
          const data = await get(q, 40);
          for (const w of data.results) {
            const rec = mapCore(w);
            if (rec.doi && (rec.hasFulltext || rec.oaUrl) && !found.has(rec.doi)) found.set(rec.doi, rec);
          }
        } catch {
          // CORE is best-effort: a failure just means fewer full texts.
        }
      }
      return found;
    },
  };
}
