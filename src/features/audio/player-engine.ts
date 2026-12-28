"use client";

import type { Item, Speaker } from "@/lib/audio/narration";
import { chapterStarts } from "@/lib/audio/narration";
import { silence, wavBlob } from "@/lib/audio/pcm";
import { encodeMp3, loadTTS, onModelProgress, speak, ttsParallelism } from "@/lib/tts/kokoro-browser";

export type PlayerStatus = "idle" | "loading" | "buffering" | "playing" | "paused" | "ended" | "error";

export type PlayerState = {
  status: PlayerStatus;
  modelPct: number | null;
  /** First-time download, in MB (null once cached or loaded). */
  modelMb: { loaded: number; total: number } | null;
  device: string | null;
  index: number;
  /** Seconds into the current item. */
  offset: number;
  items: number;
  ready: number;
  chapter: number;
  /** Total known duration and position (seconds) over generated items. */
  position: number;
  known: number;
  speed: number;
  scriptDone: boolean;
  error: string | null;
};

type Clip = { samples: Float32Array; rate: number; url: string; dur: number };

const GAP = 0.25;
/** Items generated ahead of the one playing (at least two per speech worker). */
const lookahead = () => Math.max(3, ttsParallelism() * 2);
/** The very first clip is kept short so sound starts within a second or two. */
const FIRST_CLIP_CHARS = 140;

/** Splits a long first item at its first sentence (or comma) so playback starts sooner. Exported for tests. */
export function splitFirst(items: Item[]): Item[] {
  const first = items[0];
  if (!first || first.text.length <= FIRST_CLIP_CHARS) return items;
  const t = first.text;
  let cut = -1;
  const m = /[.!?]["')\]]*\s/.exec(t.slice(40));
  if (m && m.index + 40 < t.length - 20) cut = m.index + 40 + m[0].length;
  else {
    const c = t.indexOf(", ", 60);
    if (c > 0 && c < t.length - 20) cut = c + 2;
  }
  if (cut <= 0) return items;
  return [{ ...first, text: t.slice(0, cut).trim() }, { ...first, text: t.slice(cut).trim() }, ...items.slice(1)];
}

/**
 * Plays a script on the device: generates speech chunk by chunk a few items
 * ahead of playback, so listening starts within seconds. Framework-free; the
 * React hook subscribes to state.
 */
export class PlayerEngine {
  private items: Item[] = [];
  private clips = new Map<number, Clip>();
  private audio: HTMLAudioElement | null = null;
  private inflight = new Set<number>();
  private disposed = false;
  private wantAll = false;
  private listeners = new Set<() => void>();
  private saveTimer: ReturnType<typeof setInterval> | null = null;
  private unsubProgress: (() => void) | null = null;
  state: PlayerState = { status: "idle", modelPct: null, modelMb: null, device: null, index: 0, offset: 0, items: 0, ready: 0, chapter: 0, position: 0, known: 0, speed: 1, scriptDone: false, error: null };

  constructor(
    private opts: { voices: Record<Speaker, string>; chapterCount: number; storageKey?: string; version?: string },
  ) {}

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getState = () => this.state;

  private set(p: Partial<PlayerState>) {
    this.state = { ...this.state, ...p };
    this.listeners.forEach((l) => l());
  }

  private known() {
    let pos = 0;
    let total = 0;
    for (let i = 0; i < this.items.length; i++) {
      const c = this.clips.get(i);
      if (!c) continue;
      total += c.dur;
      if (i < this.state.index) pos += c.dur;
    }
    return { position: pos + this.state.offset, known: total };
  }

  private refresh(extra: Partial<PlayerState> = {}) {
    const { position, known } = this.known();
    this.set({ ready: this.clips.size, items: this.items.length, chapter: this.items[this.state.index]?.chapter ?? this.state.chapter, position, known, ...extra });
  }

  setChapterCount(n: number) {
    this.opts.chapterCount = n;
  }
  setVersion(v: string) {
    this.opts.version = v;
  }

  /** Adds script items (podcast chapters arrive one at a time). */
  append(items: Item[], done = false) {
    this.items.push(...(this.items.length === 0 ? splitFirst(items) : items));
    this.refresh({ scriptDone: done });
    this.generate();
    if (this.state.status === "buffering") void this.playIndex(this.state.index, this.state.offset);
  }
  finishScript() {
    this.refresh({ scriptDone: true });
    if (this.state.status === "buffering" && this.state.index >= this.items.length) this.set({ status: "ended" });
  }

  async start(resume = true) {
    if (this.disposed) return;
    this.set({ status: "loading", error: null });
    this.unsubProgress = onModelProgress((p) => this.set({ modelPct: (p.loaded / p.total) * 100, modelMb: { loaded: p.loaded / 1e6, total: p.total / 1e6 } }));
    try {
      const device = await loadTTS();
      this.set({ device, modelPct: 100, modelMb: null });
    } catch (e) {
      this.set({ status: "error", error: `The speech engine couldn't load: ${(e as Error).message}` });
      return;
    }
    let index = 0;
    let offset = 0;
    if (resume && this.opts.storageKey) {
      try {
        const saved = JSON.parse(localStorage.getItem(this.opts.storageKey) ?? "null") as { index: number; offset: number; version?: string } | null;
        if (saved && saved.version === this.opts.version && saved.index < this.items.length) ({ index, offset } = saved);
      } catch {
        /* ignore */
      }
    }
    this.saveTimer = setInterval(() => this.savePosition(), 5000);
    await this.playIndex(index, offset);
  }

  private savePosition() {
    if (!this.opts.storageKey) return;
    const s = this.state;
    if (s.status === "playing" || s.status === "paused") {
      const offset = this.audio?.currentTime ?? s.offset;
      localStorage.setItem(this.opts.storageKey, JSON.stringify({ index: s.index, offset, version: this.opts.version }));
    }
  }

  /** The next item to generate: the playing one first, then the ones after it. */
  private nextMissing(): number {
    const limit = this.wantAll ? this.items.length : Math.min(this.items.length, this.state.index + 1 + lookahead());
    for (let i = this.state.index; i < limit; i++) if (!this.clips.has(i) && !this.inflight.has(i)) return i;
    if (this.wantAll) for (let i = 0; i < this.items.length; i++) if (!this.clips.has(i) && !this.inflight.has(i)) return i;
    return -1;
  }

  /** Keeps every speech worker busy: up to ttsParallelism() items are generated at once. */
  private generate() {
    if (this.disposed || this.state.status === "error") return;
    while (this.inflight.size < ttsParallelism()) {
      const next = this.nextMissing();
      if (next === -1) return;
      this.inflight.add(next);
      void this.produce(next).finally(() => {
        this.inflight.delete(next);
        this.generate();
      });
    }
  }

  private async produce(i: number) {
    const it = this.items[i];
    try {
      const r = await speak(it.text, this.opts.voices[it.speaker] ?? this.opts.voices.A);
      if (this.disposed) return;
      const pad = silence(GAP, r.sampleRate);
      const samples = new Float32Array(r.samples.length + pad.length);
      samples.set(r.samples);
      this.clips.set(i, { samples, rate: r.sampleRate, url: URL.createObjectURL(wavBlob(samples, r.sampleRate)), dur: samples.length / r.sampleRate });
      this.refresh();
      if (this.state.status === "buffering" && i === this.state.index) void this.playIndex(this.state.index, this.state.offset);
    } catch (e) {
      if (!this.disposed) this.set({ status: "error", error: (e as Error).message });
    }
  }

  private async playIndex(index: number, offset = 0) {
    if (this.disposed) return;
    if (index >= this.items.length) {
      if (this.state.scriptDone) {
        this.set({ status: "ended", index: Math.max(0, this.items.length - 1), offset: 0 });
        if (this.opts.storageKey) localStorage.removeItem(this.opts.storageKey);
      } else this.set({ status: "buffering", index, offset: 0 });
      return;
    }
    this.set({ index, offset });
    const clip = this.clips.get(index);
    this.generate();
    if (!clip) {
      this.refresh({ status: "buffering" });
      return;
    }
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.preservesPitch = true;
      this.audio.addEventListener("ended", () => void this.playIndex(this.state.index + 1, 0));
      this.audio.addEventListener("timeupdate", () => {
        if (this.audio) this.refresh({ offset: this.audio.currentTime });
      });
    }
    this.audio.src = clip.url;
    this.audio.playbackRate = this.state.speed;
    this.audio.currentTime = Math.min(offset, Math.max(0, clip.dur - 0.05));
    try {
      await this.audio.play();
      this.refresh({ status: "playing" });
    } catch {
      // autoplay blocked: wait for a tap
      this.refresh({ status: "paused" });
    }
  }

  toggle() {
    const s = this.state.status;
    if (s === "playing") this.pause();
    else if (s === "ended") void this.playIndex(0, 0);
    else if (s === "paused" && this.audio) {
      void this.audio.play().then(() => this.set({ status: "playing" }));
    } else if (s === "idle") void this.start();
  }

  pause() {
    this.audio?.pause();
    this.set({ status: "paused" });
    this.savePosition();
  }

  /** Moves by ±seconds across already generated chunks. */
  seek(delta: number) {
    let i = this.state.index;
    let t = (this.audio?.currentTime ?? this.state.offset) + delta;
    while (t < 0 && i > 0 && this.clips.has(i - 1)) {
      i--;
      t += this.clips.get(i)!.dur;
    }
    while (this.clips.has(i) && t > this.clips.get(i)!.dur && this.clips.has(i + 1)) {
      t -= this.clips.get(i)!.dur;
      i++;
    }
    const wasPlaying = this.state.status === "playing" || this.state.status === "buffering";
    void this.playIndex(i, Math.max(0, t)).then(() => {
      if (!wasPlaying) this.pause();
    });
  }

  jumpChapter(ch: number) {
    const i = this.items.findIndex((it) => it.chapter === ch);
    if (i >= 0) void this.playIndex(i, 0);
  }

  setSpeed(speed: number) {
    if (this.audio) this.audio.playbackRate = speed;
    this.set({ speed });
  }

  /** Generates everything (if needed) and encodes one MP3 with chapter start times. */
  async renderMp3(onProgress: (done: number, total: number) => void): Promise<{ bytes: Uint8Array; duration: number; starts: number[] }> {
    this.wantAll = true;
    this.generate();
    await new Promise<void>((resolve, reject) => {
      const check = () => {
        onProgress(this.clips.size, this.items.length);
        if (this.state.status === "error") return reject(new Error(this.state.error ?? "speech failed"));
        if (this.state.scriptDone && this.clips.size >= this.items.length) return resolve();
        setTimeout(check, 400);
      };
      check();
    });
    this.wantAll = false;
    const clips = this.items.map((_, i) => this.clips.get(i)!);
    const rate = clips[0]?.rate ?? 24000;
    const bytes = await encodeMp3(clips.map((c) => c.samples), rate);
    const durations = clips.map((c) => c.dur);
    return { bytes, duration: durations.reduce((s, d) => s + d, 0), starts: chapterStarts(this.items, durations, this.opts.chapterCount) };
  }

  dispose() {
    this.disposed = true;
    this.savePosition();
    if (this.saveTimer) clearInterval(this.saveTimer);
    this.unsubProgress?.();
    this.audio?.pause();
    this.audio = null;
    this.clips.forEach((c) => URL.revokeObjectURL(c.url));
    this.clips.clear();
  }
}
