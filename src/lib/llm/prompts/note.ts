import { z } from "zod";
import type { ChatMessage } from "../types";

export const noteSchema = z.object({
  main_argument: z.string().min(1),
  context: z.string().default(""),
  method: z.string().default(""),
  findings: z.array(z.string()).min(1).max(10),
  key_terms: z.array(z.object({ term: z.string(), meaning: z.string() })).max(15).default([]),
  position_in_debate: z.string().default(""),
  limitations: z.string().default(""),
  why_it_matters: z.string().default(""),
  basis: z.enum(["full_text", "abstract_only", "uploaded"]),
});
export type PaperNote = z.infer<typeof noteSchema>;

export type NoteBasis = "full text" | "abstract only" | "uploaded document";

/** Trims text to fit free-tier context windows (keeps the start and the end, where conclusions live). */
export function trimText(text: string, max = 24_000): string {
  if (text.length <= max) return text;
  const head = Math.floor(max * 0.75);
  return `${text.slice(0, head)}\n[…]\n${text.slice(text.length - (max - head))}`;
}

export function notePrompt(i: {
  title: string;
  authors: string;
  year: number | null;
  venue: string | null;
  basis: NoteBasis;
  text: string;
}): ChatMessage[] {
  return [
    {
      role: "system",
      content:
        'You extract faithful, structured notes from one scholarly text. Only state what the text supports. If the text is only an abstract, say so in "basis" and keep claims modest.',
    },
    {
      role: "user",
      content: `Title: ${i.title} | Authors: ${i.authors} | Year: ${i.year ?? "n.d."} | Venue: ${i.venue ?? "—"}
Basis: ${i.basis}
Text:
${trimText(i.text)}
Return JSON: {
  "main_argument": string,
  "context": string,
  "method": string,
  "findings": string[],          // 2–6 specific findings
  "key_terms": [{"term": string, "meaning": string}],
  "position_in_debate": string,  // what it argues for/against
  "limitations": string,
  "why_it_matters": string,
  "basis": "full_text" | "abstract_only" | "uploaded"
}`,
    },
  ];
}
