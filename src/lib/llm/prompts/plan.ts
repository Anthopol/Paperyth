import { z } from "zod";
import type { ChatMessage } from "../types";

export const planSchema = z.object({
  concepts: z.array(z.string().min(1)).min(1).max(12),
  academic_terms: z.array(z.string().min(1)).max(30).default([]),
  queries: z.array(z.string().min(2)).min(1).max(8),
  include_foundational: z.boolean().default(true),
  notes: z.string().default(""),
});
export type SearchPlan = z.infer<typeof planSchema>;

export function planPrompt(i: { topic: string; thesis?: string | null; yearFrom?: number | null; yearTo?: number | null }): ChatMessage[] {
  return [
    {
      role: "system",
      content:
        "You are an expert research librarian who works across every academic field. You recognise which field (or fields) an idea belongs to and turn it into a precise search plan in that field's own vocabulary.",
    },
    {
      role: "user",
      content: `Idea: ${i.topic}
Researcher's question/thesis (optional): ${i.thesis || "—"}
Year range (optional): ${i.yearFrom ?? ""}–${i.yearTo ?? ""}
Return JSON: {
  "concepts": string[],            // 3–8 core concepts
  "academic_terms": string[],      // field vocabulary and synonyms a scholar would use
  "queries": string[],             // 3–5 search queries, each 2–6 words, varied angles
  "include_foundational": boolean, // true if older seminal work matters for this idea
  "notes": string                  // one sentence on the angle you chose
}`,
    },
  ];
}
