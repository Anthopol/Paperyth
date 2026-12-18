import { z } from "zod";
import type { ChatMessage } from "../types";

export const podcastSchema = z.object({
  chapters: z
    .array(
      z.object({
        heading: z.string().min(1),
        lines: z.array(z.object({ speaker: z.enum(["A", "B"]), text: z.string().min(1) })).min(1),
      }),
    )
    .min(1),
});
export type PodcastScript = z.infer<typeof podcastSchema>;

export function podcastPrompt(i: { synthesisText: string }): ChatMessage[] {
  return [
    {
      role: "system",
      content:
        "Turn a synthesis into a natural conversation between two curious, knowledgeable hosts (Host A leads, Host B asks sharp questions). Keep every finding attributed by name and year spoken naturally. Add nothing that isn't in the text.",
    },
    {
      role: "user",
      content: `Synthesis: ${i.synthesisText}
Return JSON: { "chapters": [{ "heading": string, "lines": [{"speaker": "A"|"B", "text": string}] }] }`,
    },
  ];
}
