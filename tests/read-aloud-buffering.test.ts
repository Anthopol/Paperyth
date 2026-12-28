import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { estimateSeconds, fmtWait, waitSeconds } from "@/lib/audio/buffering";

describe("waitSeconds: buffer once, then play to the end", () => {
  it("plays at once when the device keeps up", () => {
    expect(waitSeconds({ buffered: 2, remaining: 600, rate: 2, speed: 1 })).toBe(0);
  });

  it("plays at once when nothing is left to generate", () => {
    expect(waitSeconds({ buffered: 30, remaining: 0, rate: 0.1, speed: 1 })).toBe(0);
  });

  it("waits just long enough on a slow device, and the wait really prevents a stall", () => {
    const rate = 0.6;
    const speed = 1;
    const remaining = 600; // 10 min still to make
    const w = waitSeconds({ buffered: 0, remaining, rate, speed });
    expect(w).toBeGreaterThan(0);
    // Simulate: wait w seconds, then play while generating at the measured rate.
    const g = rate; // the 15% margin must leave room at the real measured speed
    let made = g * w;
    let played = 0;
    const total = remaining;
    for (let t = 0; made < total; t += 0.5) {
      made = Math.min(total, made + g * 0.5);
      played += speed * 0.5;
      expect(played).toBeLessThanOrEqual(made + 1e-6);
    }
  });

  it("waits less when more is already buffered, more at a faster speed", () => {
    const a = waitSeconds({ buffered: 0, remaining: 300, rate: 0.5, speed: 1 });
    const b = waitSeconds({ buffered: 60, remaining: 300, rate: 0.5, speed: 1 });
    const c = waitSeconds({ buffered: 0, remaining: 300, rate: 0.5, speed: 1.5 });
    expect(b).toBeLessThan(a);
    expect(c).toBeGreaterThan(a);
  });

  it("formats and estimates", () => {
    expect(estimateSeconds(150, null)).toBeCloseTo(10);
    expect(estimateSeconds(100, 0.05)).toBeCloseTo(5);
    expect(fmtWait(42)).toBe("about 40 s");
    expect(fmtWait(200)).toBe("about 3 min");
  });
});

// ---- the engine, with a fake speech engine that is slower than playback ----

const SAMPLE_RATE = 1000;
let inflight = 0;
let peak = 0;
const spoken: string[] = [];

vi.mock("@/lib/tts/kokoro-browser", () => ({
  loadTTS: async () => "wasm",
  onModelProgress: () => () => undefined,
  ttsParallelism: () => 2,
  encodeMp3: async () => new Uint8Array(1),
  // Every sentence is 4 s of audio and takes 5 s to make: 2 workers => 1.6 s of audio per second.
  speak: async (text: string) => {
    inflight++;
    peak = Math.max(peak, inflight);
    spoken.push(text);
    await new Promise((r) => setTimeout(r, 5000));
    inflight--;
    return { samples: new Float32Array(4 * SAMPLE_RATE), sampleRate: SAMPLE_RATE };
  },
}));

class FakeAudio {
  static last: FakeAudio | null = null;
  src = "";
  currentTime = 0;
  playbackRate = 1;
  preservesPitch = true;
  private handlers: Record<string, (() => void)[]> = {};
  constructor() {
    FakeAudio.last = this;
  }
  addEventListener(ev: string, fn: () => void) {
    (this.handlers[ev] ??= []).push(fn);
  }
  async play() {}
  pause() {}
  fire(ev: string) {
    this.handlers[ev]?.forEach((f) => f());
  }
}

describe("PlayerEngine", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    inflight = 0;
    peak = 0;
    spoken.length = 0;
    vi.stubGlobal("Audio", FakeAudio);
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    });
    URL.createObjectURL = () => "blob:x";
    URL.revokeObjectURL = () => undefined;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const items = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      text: `Sentence number ${i} with some words in it.`,
      speaker: "A" as const,
      chapter: 0,
    }));

  it("keeps generating to the end in the background, not just a few sentences ahead", async () => {
    const { PlayerEngine } = await import("@/features/audio/player-engine");
    const e = new PlayerEngine({ voices: { A: "v", B: "v" }, chapterCount: 1 });
    e.append(items(20), true);
    await e.start(false);
    await vi.advanceTimersByTimeAsync(5000 * 11);
    expect(e.getState().ready).toBe(20);
    expect(peak).toBe(2); // both workers busy, never more
  });

  it("starts immediately when the device is faster than playback, and never re-buffers", async () => {
    const { PlayerEngine } = await import("@/features/audio/player-engine");
    const e = new PlayerEngine({ voices: { A: "v", B: "v" }, chapterCount: 1 });
    e.append(items(12), true);
    await e.start(false);
    await vi.advanceTimersByTimeAsync(5001);
    expect(e.getState().status).toBe("playing");
    // Play through: each clip lasts ~4.25 s.
    const statuses = new Set<string>();
    for (let i = 0; i < 11; i++) {
      await vi.advanceTimersByTimeAsync(4250);
      FakeAudio.last!.fire("ended");
      statuses.add(e.getState().status);
    }
    expect(statuses.has("buffering")).toBe(false);
  });

  it("on a slow device it waits once with a countdown, then plays to the end without stopping", async () => {
    const { PlayerEngine } = await import("@/features/audio/player-engine");
    const e = new PlayerEngine({ voices: { A: "v", B: "v" }, chapterCount: 1 });
    e.append(items(30), true);
    await e.start(false);
    e.setSpeed(2); // playback at 2x: 2 s of audio per second > 1.6 made per second
    await vi.advanceTimersByTimeAsync(5001);
    const s = e.getState();
    expect(s.status).toBe("buffering");
    expect(s.canPlayNow).toBe(true);
    expect(s.startsIn).toBeGreaterThan(0);
    // Wait until it starts by itself.
    let waited = 0;
    while (e.getState().status === "buffering" && waited < 120_000) {
      await vi.advanceTimersByTimeAsync(1000);
      waited += 1000;
    }
    expect(e.getState().status).toBe("playing");
    // Play everything at 2x (each 4.25 s clip lasts ~2.1 s): it must never stop again.
    let stalls = 0;
    for (let i = 0; i < 29; i++) {
      await vi.advanceTimersByTimeAsync(2125);
      FakeAudio.last!.fire("ended");
      if (e.getState().status === "buffering") stalls++;
    }
    expect(stalls).toBe(0);
  });

  it("'play now' starts at once even when it would rather buffer", async () => {
    const { PlayerEngine } = await import("@/features/audio/player-engine");
    const e = new PlayerEngine({ voices: { A: "v", B: "v" }, chapterCount: 1 });
    e.append(items(30), true);
    await e.start(false);
    e.setSpeed(2);
    await vi.advanceTimersByTimeAsync(5001);
    expect(e.getState().status).toBe("buffering");
    e.playNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(e.getState().status).toBe("playing");
  });
});
