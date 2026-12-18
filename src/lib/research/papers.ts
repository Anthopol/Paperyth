import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PaperRecord } from "@/lib/sources/types";

export type PaperRow = {
  id: string;
  openalex_id: string | null;
  doi: string | null;
  title: string;
  authors: { name: string }[];
  year: number | null;
  venue: string | null;
  abstract: string | null;
  cited_by_count: number;
  referenced_works: string[];
  oa_url: string | null;
  core_id: string | null;
  has_fulltext: boolean;
  fulltext?: string | null;
  source: string;
};

export const PAPER_PUBLIC_COLUMNS =
  "id, openalex_id, doi, title, authors, year, venue, abstract, cited_by_count, referenced_works, oa_url, core_id, has_fulltext, source";

function toRow(r: PaperRecord) {
  return {
    openalex_id: r.openalexId,
    doi: r.doi,
    title: r.title,
    authors: r.authors,
    year: r.year,
    venue: r.venue,
    abstract: r.abstract,
    cited_by_count: r.citedByCount,
    referenced_works: r.referencedWorks,
    oa_url: r.oaUrl,
    core_id: r.coreId,
    has_fulltext: r.hasFulltext,
    fulltext: r.fulltext,
    source: r.source,
  };
}

/**
 * Upserts records into the shared papers cache (service role). Existing rows
 * are matched by OpenAlex id, then DOI. Full text from CORE is merged into an
 * existing row but never overwritten with nothing.
 */
export async function upsertPapers(admin: SupabaseClient, records: PaperRecord[]): Promise<PaperRow[]> {
  if (!records.length) return [];
  const oaIds = records.map((r) => r.openalexId).filter((x): x is string => Boolean(x));
  const dois = records.map((r) => r.doi).filter((x): x is string => Boolean(x));
  const existing: PaperRow[] = [];
  for (let i = 0; i < oaIds.length; i += 200) {
    const { data } = await admin.from("papers").select(PAPER_PUBLIC_COLUMNS).in("openalex_id", oaIds.slice(i, i + 200));
    existing.push(...((data ?? []) as PaperRow[]));
  }
  for (let i = 0; i < dois.length; i += 200) {
    const { data } = await admin.from("papers").select(PAPER_PUBLIC_COLUMNS).in("doi", dois.slice(i, i + 200));
    for (const row of (data ?? []) as PaperRow[]) if (!existing.some((e) => e.id === row.id)) existing.push(row);
  }
  const byOa = new Map(existing.filter((e) => e.openalex_id).map((e) => [e.openalex_id!, e]));
  const byDoi = new Map(existing.filter((e) => e.doi).map((e) => [e.doi!, e]));

  const out: PaperRow[] = [];
  const toInsert: PaperRecord[] = [];
  const seen = new Set<string>();
  for (const r of records) {
    const key = r.openalexId ?? (r.doi ? `doi:${r.doi}` : `core:${r.coreId}`);
    if (seen.has(key)) continue;
    seen.add(key);
    const hit = (r.openalexId && byOa.get(r.openalexId)) || (r.doi && byDoi.get(r.doi)) || null;
    if (hit) {
      if (r.hasFulltext && !hit.has_fulltext) {
        await admin.from("papers").update({ has_fulltext: true, fulltext: r.fulltext, core_id: r.coreId }).eq("id", hit.id);
        hit.has_fulltext = true;
        hit.core_id = r.coreId;
      }
      out.push(hit);
    } else toInsert.push(r);
  }
  for (let i = 0; i < toInsert.length; i += 100) {
    const { data, error } = await admin.from("papers").insert(toInsert.slice(i, i + 100).map(toRow)).select(PAPER_PUBLIC_COLUMNS);
    if (error) throw error;
    out.push(...((data ?? []) as PaperRow[]));
  }
  return out;
}

/** "Adeyemi" from [{name:"Tunde Adeyemi"}]; adds "et al." for 3+ authors. */
export function citeName(authors: { name: string }[] | null | undefined): string {
  const list = (authors ?? []).filter((a) => a?.name);
  if (!list.length) return "Anonymous";
  const surname = (n: string) => {
    const parts = n.trim().split(/\s+/);
    return parts[parts.length - 1].replace(/[,.]$/, "");
  };
  if (list.length === 1) return surname(list[0].name);
  if (list.length === 2) return `${surname(list[0].name)} and ${surname(list[1].name)}`;
  return `${surname(list[0].name)} et al.`;
}
