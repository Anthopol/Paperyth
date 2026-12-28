import type { Step } from "./types";

/** How much of the writing time each step takes, roughly (notes and sections dominate). */
const WEIGHTS: Record<string, number> = { notes: 0.35, outline: 0.1, sections: 0.45, finalize: 0.1 };

/** Overall progress, counting partly-done steps (e.g. 5 of 18 papers read). Exported for tests. */
export function writingPercent(steps: Step[], sections: { status: string }[]): number {
  let sum = 0;
  for (const [name, w] of Object.entries(WEIGHTS)) {
    const s = steps.find((x) => x.name === name);
    if (!s) continue;
    if (s.status === "done") sum += w;
    else if (name === "sections" && sections.length) sum += (w * sections.filter((x) => x.status === "done").length) / sections.length;
    else if (s.progress && s.progress.total > 0) sum += (w * s.progress.done) / s.progress.total;
  }
  return Math.min(100, Math.round(sum * 100));
}
