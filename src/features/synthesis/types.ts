import type { JSONNode } from "@/lib/citations/render";
import type { Anchor } from "@/lib/annotations/anchor";

export type Reference = {
  alias: string;
  paperId: string | null;
  documentId: string | null;
  label: string;
  surname: string;
  year: number | null;
  abstractOnly: boolean;
  title: string;
  authors: { name: string }[];
  basis: "full text" | "abstract only" | "uploaded document";
  venue: string | null;
  doi: string | null;
  oaUrl: string | null;
};

export type Annotation = {
  id: string;
  synthesis_id: string;
  kind: "highlight" | "note";
  anchor: Anchor;
  body: string | null;
  audio_url: string | null;
  color: string | null;
  created_at: string;
};

export type SynthesisData = {
  synthesis: {
    id: string;
    title: string;
    doc: JSONNode;
    commentary: JSONNode | null;
    commentary_position: "top" | "bottom";
    word_count: number | null;
    visibility: "private" | "public";
    public_slug: string | null;
    published_at: string | null;
    validation_report: unknown;
    updated_at: string;
    ai_original?: JSONNode | null;
  };
  collection: {
    id: string;
    topic: string;
    level: string;
    length: string;
    year_from: number | null;
    year_to: number | null;
    tags: string[];
    thesis: string | null;
    created_at: string;
  };
  references: Reference[];
  annotations: Annotation[];
};
