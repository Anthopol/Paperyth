/**
 * When to start (or resume) playback so it doesn't stop again, the way a video
 * player buffers. Speech is generated on the device; if the device makes audio
 * slower than it is played, starting at once means stopping every few sentences.
 * Instead we wait once, just long enough that generation stays ahead to the end.
 *
 * Model: generation runs at `rate` seconds of audio per real second; playback
 * uses `speed` seconds of audio per real second. With `buffered` seconds ready
 * ahead and `remaining` seconds still to generate, playback never catches up when
 *   buffered >= remaining * (speed - rate) / rate.
 * While waiting, the buffer grows at `rate`, which gives the wait time below.
 */
export type BufferInput = {
  /** Seconds of audio ready, in order, from the current position. */
  buffered: number;
  /** Estimated seconds of audio not generated yet (up to the end). */
  remaining: number;
  /** Measured generation speed: seconds of audio per real second (all workers together). */
  rate: number;
  /** Playback speed (1 = normal). */
  speed: number;
};

/** Safety margin: assume generation is 15% slower than measured. */
const MARGIN = 1.15;

/** Real seconds to wait before playing; 0 means play now. */
export function waitSeconds({ buffered, remaining, rate, speed }: BufferInput): number {
  if (remaining <= 0) return 0;
  if (!(rate > 0)) return Infinity;
  const g = rate / MARGIN;
  if (g >= speed) return 0; // the device keeps up: no need to wait
  const k = (speed - g) / g;
  const w = (k * remaining - buffered) / speed;
  return w > 0 ? w : 0;
}

/** Seconds of speech for a text, from the measured seconds per character (about 15 characters a second at first). */
export function estimateSeconds(chars: number, secPerChar: number | null): number {
  return chars * (secPerChar && secPerChar > 0 ? secPerChar : 1 / 15);
}

/** "about 40 s" / "about 3 min" */
export function fmtWait(s: number): string {
  if (!Number.isFinite(s)) return "a moment";
  if (s < 60) return `about ${Math.max(5, Math.round(s / 5) * 5)} s`;
  return `about ${Math.round(s / 60)} min`;
}
