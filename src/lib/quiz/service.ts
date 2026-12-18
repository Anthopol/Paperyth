import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { docSections, docToText, type AliasInfo, type JSONNode } from "@/lib/citations/render";
import { TOKEN_RE, parseTokens } from "@/lib/citations/tokens";
import type { QuizQuestion } from "@/lib/llm/prompts/quiz";
import { HttpError } from "@/lib/errors";

/** Above this, the bank is written in two calls (first half of sections, then the rest). */
export const SPLIT_CHARS = 14_000;
export const BANK_SIZE = 24;

export type SectionChunk = { index: number; heading: string; text: string };

export function sectionChunks(doc: JSONNode): SectionChunk[] {
  return docSections(doc).map((s, index) => ({ index, heading: s.heading, text: docToText({ type: "doc", content: s.nodes }, "alias") }));
}

export function compact(chunks: SectionChunk[], maxChars = 24_000) {
  const per = Math.floor(maxChars / Math.max(1, chunks.length));
  return chunks.map((c) => `## [section ${c.index}] ${c.heading}\n${c.text.length > per ? `${c.text.slice(0, per)}…` : c.text}`).join("\n\n");
}

/** Splits the sections into the parts written per call. */
export function parts(chunks: SectionChunk[]): SectionChunk[][] {
  const total = chunks.reduce((n, c) => n + c.text.length, 0);
  if (total <= SPLIT_CHARS || chunks.length < 2) return [chunks];
  const mid = Math.ceil(chunks.length / 2);
  return [chunks.slice(0, mid), chunks.slice(mid)];
}

/** Citation tokens inside quiz text become readable names; unknown ones are dropped (never invented). */
export function citeText(s: string, aliases: Map<string, AliasInfo>): string {
  return s
    .replace(TOKEN_RE, (m) => {
      const labels = parseTokens(m)
        .flatMap((t) => t.aliases)
        .map((a) => aliases.get(a)?.label)
        .filter(Boolean);
      return labels.length ? `(${labels.join("; ")})` : "";
    })
    .replace(/\bP\d{1,3}\b/g, (a) => aliases.get(a)?.label ?? "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export type StoredQuestion = Omit<QuizQuestion, "id"> & { id: string };

/** Cleans AI questions: known aliases only, valid section, readable citations, fresh ids. */
export function cleanQuestions(raw: QuizQuestion[], aliases: Map<string, AliasInfo>, sectionCount: number, startId: number): StoredQuestion[] {
  const seen = new Set<string>();
  const out: StoredQuestion[] = [];
  for (const q of raw) {
    const prompt = citeText(q.prompt, aliases);
    const key = prompt.toLowerCase();
    if (!prompt || seen.has(key)) continue;
    seen.add(key);
    const options = q.options ? q.options.map((o) => citeText(o, aliases)) : null;
    const answer = citeText(q.answer, aliases);
    if (q.type === "mcq" && (!options || options.length !== 4 || !options.includes(answer) || new Set(options).size !== 4)) continue;
    out.push({
      ...q,
      id: `q${startId + out.length + 1}`,
      prompt,
      options: q.type === "mcq" ? options : null,
      answer,
      explanation: citeText(q.explanation ?? "", aliases),
      section_index: Math.min(Math.max(0, q.section_index), Math.max(0, sectionCount - 1)),
      aliases: [...new Set(q.aliases.map((a) => a.replace(/[[\]\s]/g, "").toUpperCase()).filter((a) => aliases.has(a)))],
    });
  }
  return out;
}

export function normalise(s: string) {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export async function loadOwnSynthesis(db: SupabaseClient, collectionId: string) {
  const { data } = await db.from("syntheses").select("id, title, doc, collection_id").eq("collection_id", collectionId).maybeSingle();
  if (!data) throw new HttpError(404, "not_found", "No synthesis yet");
  return data as { id: string; title: string; doc: JSONNode; collection_id: string };
}

export type QuizRow = { id: string; synthesis_id: string; user_id: string; questions: { items: StoredQuestion[]; parts: number; done: number } | StoredQuestion[]; created_at: string };

/** Quizzes store { items, parts, done } so generation can resume part by part. */
export function quizItems(q: QuizRow["questions"]) {
  return Array.isArray(q) ? { items: q, parts: 1, done: 1 } : q;
}
