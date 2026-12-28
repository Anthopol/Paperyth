import { env } from "@/lib/env";
import { getJson, type Sleep } from "./http";
import type { PaperRecord, PaperSource, SearchFilters } from "./types";

const BASE = "https://api.openalex.org";
const SELECT = [
  "id",
  "doi",
  "display_name",
  "publication_year",
  "authorships",
  "primary_location",
  "abstract_inverted_index",
  "cited_by_count",
  "referenced_works",
  "open_access",
  "best_oa_location",
  "type",
].join(",");

type OAWork = {
  id: string;
  doi?: string | null;
  display_name?: string | null;
  title?: string | null;
  publication_year?: number | null;
  authorships?: { author?: { display_name?: string | null } }[];
  primary_location?: { source?: { display_name?: string | null } | null; landing_page_url?: string | null } | null;
  abstract_inverted_index?: Record<string, number[]> | null;
  cited_by_count?: number;
  referenced_works?: string[];
  open_access?: { is_oa?: boolean; oa_url?: string | null } | null;
  best_oa_location?: { pdf_url?: string | null; landing_page_url?: string | null } | null;
};

type OAList = { results: OAWork[]; meta?: { count?: number } };

/** Rebuilds an abstract from OpenAlex's inverted index. */
export function invertedIndexToText(idx: Record<string, number[]> | null | undefined): string | null {
  if (!idx) return null;
  const words: string[] = [];
  for (const [word, positions] of Object.entries(idx)) for (const p of positions) words[p] = word;
  const text = words.filter((w) => w !== undefined).join(" ").trim();
  return text || null;
}

/** "https://openalex.org/W123" → "W123" */
export function shortId(id: string) {
  return id.replace(/^https?:\/\/openalex\.org\//i, "");
}

export function normaliseDoi(doi: string | null | undefined) {
  if (!doi) return null;
  return doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").toLowerCase();
}

export function mapWork(w: OAWork): PaperRecord {
  return {
    openalexId: shortId(w.id),
    doi: normaliseDoi(w.doi),
    title: (w.display_name ?? w.title ?? "Untitled").trim(),
    authors: (w.authorships ?? []).map((a) => ({ name: a.author?.display_name ?? "Unknown" })).slice(0, 25),
    year: w.publication_year ?? null,
    venue: w.primary_location?.source?.display_name ?? null,
    abstract: invertedIndexToText(w.abstract_inverted_index),
    citedByCount: w.cited_by_count ?? 0,
    referencedWorks: (w.referenced_works ?? []).map(shortId),
    oaUrl: w.best_oa_location?.pdf_url ?? w.open_access?.oa_url ?? w.best_oa_location?.landing_page_url ?? null,
    coreId: null,
    hasFulltext: false,
    fulltext: null,
    source: "openalex",
  };
}

function yearFilter(f?: SearchFilters) {
  const parts: string[] = [];
  if (f?.yearFrom) parts.push(`from_publication_date:${f.yearFrom}-01-01`);
  if (f?.yearTo) parts.push(`to_publication_date:${f.yearTo}-12-31`);
  return parts;
}

export function openAlex(opts: { apiKey?: string; sleep?: Sleep } = {}): PaperSource {
  const key = opts.apiKey ?? env.openalexKey();
  const withKey = (u: URLSearchParams) => {
    if (key) u.set("api_key", key);
    return u;
  };
  return {
    id: "openalex",
    async search(query, filters) {
      const filter = ["type:article|book-chapter|book|review|dissertation", "has_abstract:true", ...yearFilter(filters), ...(filters?.openAccessOnly ? ["is_oa:true"] : [])];
      const params = withKey(
        new URLSearchParams({
          search: query,
          filter: filter.join(","),
          per_page: String(filters?.perPage ?? 100),
          select: SELECT,
        }),
      );
      const data = await getJson<OAList>(`${BASE}/works?${params}`, { sleep: opts.sleep });
      return data.results.map(mapWork);
    },
    async getByIds(ids) {
      const unique = [...new Set(ids.map(shortId))];
      const out: PaperRecord[] = [];
      for (let i = 0; i < unique.length; i += 50) {
        const batch = unique.slice(i, i + 50);
        const params = withKey(new URLSearchParams({ filter: `openalex:${batch.join("|")}`, per_page: "50", select: SELECT }));
        const data = await getJson<OAList>(`${BASE}/works?${params}`, { sleep: opts.sleep });
        out.push(...data.results.map(mapWork));
      }
      return out;
    },
  };
}
