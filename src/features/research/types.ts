import type { Collection } from "@/lib/research/collection";
import type { Step } from "@/lib/research/jobs";
import type { PaperRow } from "@/lib/research/papers";

export type { Collection, Step };

export type CollectionPaper = {
  alias: string;
  status: "candidate" | "proposed" | "kept" | "removed";
  reason: string | null;
  score: number | null;
  is_cornerstone: boolean;
  is_abstract_only: boolean;
  paper_id: string | null;
  document_id: string | null;
  papers: PaperRow | null;
  user_documents: { id: string; title: string; authors: string | null; year: number | null } | null;
};

export type SectionState = { index: number; heading: string; purpose?: string; status: "pending" | "done"; ai_text?: string; summary?: string; aliases?: string[] };

export type SynthesisSummary = {
  id: string;
  title: string | null;
  sections: SectionState[];
  outline: unknown;
  word_count: number;
  visibility: "private" | "public";
  public_slug: string | null;
  updated_at: string;
} | null;

export type ResearchState = {
  collection: Collection;
  job: { id: string; steps: Step[]; status: string; paused_until: string | null } | null;
  papers: CollectionPaper[];
  synthesis: SynthesisSummary;
};

export function paperTitle(p: CollectionPaper) {
  return p.papers?.title ?? p.user_documents?.title ?? "Untitled";
}
