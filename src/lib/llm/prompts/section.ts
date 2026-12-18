import type { ChatMessage } from "../types";

export const WORDS_PER_SECTION: Record<"short" | "medium" | "long", number> = { short: 350, medium: 500, long: 700 };

export type SectionSource = {
  alias: string;
  surname: string;
  year: number | null;
  title: string;
  basis: string;
  noteCompact: string;
};

export function sectionPrompt(i: {
  title: string;
  n: number;
  total: number;
  heading: string;
  purpose: string;
  level: "beginner" | "professional";
  thesis?: string | null;
  sources: SectionSource[];
  prevSummary: string;
  targetWords: number;
  validationReport?: string;
}): ChatMessage[] {
  const allowed = i.sources
    .map(
      (s) =>
        `${s.alias}: ${s.surname} (${s.year ?? "n.d."}), "${s.title}" — basis: ${s.basis}\n  note: ${s.noteCompact}`,
    )
    .join("\n");
  const aliasList = i.sources.map((s) => s.alias).join(", ");
  // The token examples use real allowed aliases, so the model is never shown one it may not use.
  const a1 = i.sources[0]?.alias ?? "P1";
  const a2 = i.sources[1]?.alias ?? a1;
  return [
    {
      role: "system",
      content: `You write one section of a scholarly synthesis. Every factual claim must cite its source using ONLY these tokens: [[${a1}]] or [[${a1},${a2}]]. Use ONLY the aliases listed below (${aliasList}). Never cite anything else. Never invent authors, years, titles or findings. Name researchers in the prose ("Research by {surname} ({year}) found…"). When a source is abstract-only, phrase its claims cautiously.`,
    },
    {
      role: "user",
      content: `Synthesis title: ${i.title}
Section ${i.n}/${i.total}: ${i.heading} — purpose: ${i.purpose}
Reading level: ${i.level}${i.level === "beginner" ? " (explain field terms briefly when first used; keep every important concept)" : ""}
Researcher's thesis (optional): ${i.thesis || "—"}
Allowed sources:
${allowed}
Previous section summary (for flow): ${i.prevSummary || "—"}
Write about ${i.targetWords} words of flowing prose in Markdown (no heading; the app adds it).
Then a line "---SUMMARY---" and a 2-sentence summary of this section.${
        i.validationReport
          ? `\n\nYour previous draft of this section had citation problems: ${i.validationReport}\nRewrite it. Cite every factual claim, and only with the allowed aliases.`
          : ""
      }`,
    },
  ];
}

/** Splits the model output into the section body and its summary. */
export function splitSectionOutput(text: string): { body: string; summary: string } {
  const idx = text.indexOf("---SUMMARY---");
  if (idx === -1) return { body: text.trim(), summary: "" };
  return { body: text.slice(0, idx).trim(), summary: text.slice(idx + "---SUMMARY---".length).trim() };
}
