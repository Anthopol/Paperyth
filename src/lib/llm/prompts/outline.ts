import { z } from "zod";
import type { ChatMessage } from "../types";

export const outlineSchema = z.object({
  title: z.string().min(1),
  sections: z
    .array(z.object({ heading: z.string().min(1), purpose: z.string().default(""), aliases: z.array(z.string()).default([]) }))
    .min(2)
    .max(14),
  timeline: z.array(z.object({ period: z.string(), shift: z.string(), aliases: z.array(z.string()).default([]) })).default([]),
});
export type Outline = z.infer<typeof outlineSchema>;

export const SECTION_COUNT: Record<"short" | "medium" | "long", string> = {
  short: "3–4 sections",
  medium: "5–6 sections",
  long: "7–10 sections",
};

export function outlinePrompt(i: {
  topic: string;
  thesis?: string | null;
  level: "beginner" | "professional";
  length: "short" | "medium" | "long";
  notesCompact: string;
}): ChatMessage[] {
  return [
    {
      role: "system",
      content:
        "You are a senior researcher in the field of the provided papers, planning a long, rigorous synthesis (literature review) of them. Organise by themes and debates, not paper by paper.",
    },
    {
      role: "user",
      content: `Topic: ${i.topic} | Thesis to address (optional): ${i.thesis || "—"}
Reading level: ${i.level}  // beginner: explain terms and context, never drop depth; professional: field language
Length: ${i.length}        // ${SECTION_COUNT[i.length]}
Papers (alias, year, authors, title, basis, note summary):
${i.notesCompact}
Return JSON: {
  "title": string,
  "sections": [{"heading": string, "purpose": string, "aliases": string[]}],
  "timeline": [{"period": string, "shift": string, "aliases": string[]}]
}
Always include: an Overview first, a section on where the research disagrees, a section on gaps and open questions, and a Conclusion.${
        i.thesis ? "\nShape the structure so the synthesis answers the researcher's thesis." : ""
      }`,
    },
  ];
}
