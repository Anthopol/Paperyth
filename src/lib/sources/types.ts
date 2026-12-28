/** Normalised paper record shared by every paper source. */
export type PaperRecord = {
  openalexId: string | null;
  doi: string | null;
  title: string;
  authors: { name: string }[];
  year: number | null;
  venue: string | null;
  abstract: string | null;
  citedByCount: number;
  referencedWorks: string[];
  oaUrl: string | null;
  coreId: string | null;
  hasFulltext: boolean;
  fulltext: string | null;
  source: string;
};

export type SearchFilters = { yearFrom?: number | null; yearTo?: number | null; perPage?: number; openAccessOnly?: boolean };

/** Paper source adapter (OpenAlex, CORE, …). */
export interface PaperSource {
  id: string;
  search(query: string, filters?: SearchFilters): Promise<PaperRecord[]>;
  getByIds(ids: string[]): Promise<PaperRecord[]>;
  fullText?(id: string): Promise<string | null>;
}
