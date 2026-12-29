/**
 * SM-2 spaced repetition. quality: 0–5 (≥3 = remembered).
 * A miss resets the streak and brings the item back tomorrow.
 */
export type Sm2State = { ease: number; interval_days: number; reps: number };

export function sm2(
  prev: Sm2State,
  quality: number,
  now = new Date(),
): Sm2State & { due_at: string } {
  const q = Math.max(0, Math.min(5, Math.round(quality)));
  let { ease, interval_days, reps } = prev;
  if (q < 3) {
    reps = 0;
    interval_days = 1;
  } else {
    reps += 1;
    interval_days = reps === 1 ? 1 : reps === 2 ? 6 : Math.round(Math.max(1, interval_days) * ease);
  }
  ease = Math.max(1.3, Math.round((ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))) * 100) / 100);
  const due = new Date(now.getTime() + interval_days * 86_400_000);
  return { ease, interval_days, reps, due_at: due.toISOString() };
}

export const FLASH_RATINGS = { again: 1, hard: 3, good: 4, easy: 5 } as const;
export type FlashRating = keyof typeof FLASH_RATINGS;

/** Maps a graded answer to an SM-2 quality. */
export function qualityOf(r: { correct: boolean; score: number }) {
  if (!r.correct) return r.score >= 0.4 ? 2 : 1;
  return r.score >= 0.95 ? 5 : r.score >= 0.75 ? 4 : 3;
}
