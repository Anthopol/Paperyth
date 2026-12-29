import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { docSections, docToText, type AliasInfo, type JSONNode } from "@/lib/citations/render";
import { TOKEN_RE, parseTokens } from "@/lib/citations/tokens";
import type { QuizQuestion } from "@/lib/llm/prompts/quiz";
import { HttpError } from "@/lib/errors";

/** Above this, the bank is written in two calls (first half of sections, then the rest). */
/** Text per AI call: small parts (about 6 questions each) answer faster and rarely hit a busy model's limits. */
export const PART_CHARS = 7_000;
export const MAX_PARTS = 4;
export const BANK_SIZE = 24;

export type SectionChunk = { index: number; heading: string; text: string };

export function sectionChunks(doc: JSONNode): SectionChunk[] {
  return docSections(doc).map((s, index) => ({
    index,
    heading: s.heading,
    text: docToText({ type: "doc", content: s.nodes }, "alias"),
  }));
}

export function compact(chunks: SectionChunk[], maxChars = 24_000) {
  const per = Math.floor(maxChars / Math.max(1, chunks.length));
  return chunks
    .map(
      (c) =>
        `## [section ${c.index}] ${c.heading}\n${c.text.length > per ? `${c.text.slice(0, per)}…` : c.text}`,
    )
    .join("\n\n");
}

/** Splits the sections into the parts written per call. */
/**
 * Splits the sections into 1–4 groups of similar length, one AI call each.
 * `count` keeps an unfinished bank on the split it was started with.
 */
export function parts(chunks: SectionChunk[], count?: number): SectionChunk[][] {
  const total = chunks.reduce((n, c) => n + c.text.length, 0);
  const n = Math.min(
    chunks.length,
    count ?? Math.min(MAX_PARTS, Math.max(1, Math.ceil(total / PART_CHARS))),
  );
  if (n <= 1) return [chunks];
  const out: SectionChunk[][] = [];
  let cur: SectionChunk[] = [];
  let size = 0;
  for (let i = 0; i < chunks.length; i++) {
    cur.push(chunks[i]);
    size += chunks[i].text.length;
    const groupsLeft = n - out.length - 1;
    const chunksLeft = chunks.length - i - 1;
    // close the group when it reaches its share, keeping at least one section for each remaining group
    if (groupsLeft > 0 && (size >= total / n || chunksLeft === groupsLeft)) {
      out.push(cur);
      cur = [];
      size = 0;
    }
  }
  if (cur.length) out.push(cur);
  return out;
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
export function cleanQuestions(
  raw: QuizQuestion[],
  aliases: Map<string, AliasInfo>,
  sectionCount: number,
  startId: number,
): StoredQuestion[] {
  const seen = new Set<string>();
  const out: StoredQuestion[] = [];
  for (const q of raw) {
    const prompt = citeText(q.prompt, aliases);
    const key = prompt.toLowerCase();
    if (!prompt || seen.has(key)) continue;
    seen.add(key);
    const options = q.options ? q.options.map((o) => citeText(o, aliases)) : null;
    const answer = citeText(q.answer, aliases);
    if (
      q.type === "mcq" &&
      (!options || options.length !== 4 || !options.includes(answer) || new Set(options).size !== 4)
    )
      continue;
    out.push({
      ...q,
      id: `q${startId + out.length + 1}`,
      prompt,
      options: q.type === "mcq" ? options : null,
      answer,
      explanation: citeText(q.explanation ?? "", aliases),
      section_index: Math.min(Math.max(0, q.section_index), Math.max(0, sectionCount - 1)),
      aliases: [
        ...new Set(
          q.aliases
            .map((a) => a.replace(/[[\]\s]/g, "").toUpperCase())
            .filter((a) => aliases.has(a)),
        ),
      ],
    });
  }
  return out;
}

export { normalise } from "./normalise";

export async function loadOwnSynthesis(db: SupabaseClient, collectionId: string) {
  const { data } = await db
    .from("syntheses")
    .select("id, title, doc, collection_id")
    .eq("collection_id", collectionId)
    .maybeSingle();
  if (!data) throw new HttpError(404, "not_found", "No synthesis yet");
  return data as { id: string; title: string; doc: JSONNode; collection_id: string };
}

export type QuizRow = {
  id: string;
  synthesis_id: string;
  user_id: string;
  questions: { items: StoredQuestion[]; parts: number; done: number } | StoredQuestion[];
  created_at: string;
};

/** Quizzes store { items, parts, done } so generation can resume part by part. */
export function quizItems(q: QuizRow["questions"]) {
  return Array.isArray(q) ? { items: q, parts: 1, done: 1 } : q;
}
