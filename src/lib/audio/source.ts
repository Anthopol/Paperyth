import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { HttpError } from "@/lib/errors";
import { loadSources } from "@/lib/synthesis/service";
import { authorLine } from "@/lib/research/format";
import type { JSONNode } from "@/lib/citations/render";
import { docToChapters, hashOf, paperChapters, type Chapter, type SpokenSource } from "./narration";
import type { PaperNote } from "@/lib/llm/prompts/note";

export type OwnerType = "synthesis" | "paper";
export type AudioSource = { title: string; chapters: Chapter[]; version: string };

/** Narrator chapters for a synthesis (owner-only via RLS) or a paper's brief. */
export async function loadAudioSource(db: SupabaseClient, ownerType: OwnerType, ownerId: string): Promise<AudioSource> {
  if (ownerType === "synthesis") {
    const { data } = await db.from("syntheses").select("id, collection_id, title, doc, commentary, commentary_position").eq("id", ownerId).maybeSingle();
    if (!data) throw new HttpError(404, "not_found", "Synthesis not found");
    const s = data as { collection_id: string; title: string; doc: JSONNode; commentary: JSONNode | null; commentary_position: "top" | "bottom" };
    const sources = await loadSources(db, s.collection_id);
    const spoken = new Map<string, SpokenSource>([...sources].map(([a, x]) => [a, { surname: x.surname, year: x.year }]));
    const chapters = docToChapters(s.doc, spoken, { title: s.title, commentary: s.commentary, commentaryPosition: s.commentary_position });
    return { title: s.title, chapters, version: hashOf([s.title, s.doc, s.commentary, s.commentary_position]) };
  }
  const [{ data: paper }, { data: noteRow }] = await Promise.all([
    db.from("papers").select("id, title, authors, year").eq("id", ownerId).maybeSingle(),
    db.from("paper_notes").select("note").eq("paper_id", ownerId).maybeSingle(),
  ]);
  if (!paper) throw new HttpError(404, "not_found", "Paper not found");
  const p = paper as { title: string; authors: { name: string }[]; year: number | null };
  const note = (noteRow as { note: PaperNote } | null)?.note;
  if (!note) throw new HttpError(409, "no_note", "This paper has no brief yet");
  const byline = `By ${authorLine(p.authors)}${p.year ? `, ${p.year}` : ""}`;
  return { title: p.title, chapters: paperChapters(p.title, byline, note), version: hashOf([p.title, note]) };
}
