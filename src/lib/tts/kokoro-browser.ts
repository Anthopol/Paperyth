"use client";

import type { AudioChunk, TTSEngine } from "./types";
import { chunkText } from "@/lib/audio/narration";

type Res = {
  id: number;
  error?: string;
  loaded?: number;
  total?: number;
  device?: string;
  samples?: Float32Array;
  sampleRate?: number;
  mp3?: Uint8Array;
};

/**
 * Speech runs in a small pool of Web Workers. With WASM each worker uses one
 * CPU core, so on a multi-core device several sentences are spoken at the
 * same time; with WebGPU one worker is enough. The first worker downloads the
 * model; the others load it from the browser cache afterwards.
 */
type Slot = { w: Worker; inflight: number; ready: boolean };

let pool: Slot[] = [];
let primary: Promise<string> | null = null;
let seq = 0;
const pending = new Map<
  number,
  { slot: Slot; resolve: (r: Res) => void; reject: (e: Error) => void }
>();
const progressListeners = new Set<(p: { loaded: number; total: number }) => void>();

/** How many workers this device can run well (memory and cores; phones stay small). */
export function poolSizeFor(nav: {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  userAgent?: string;
}): number {
  const cores = nav.hardwareConcurrency ?? 2;
  const mem = nav.deviceMemory ?? 4;
  const mobile = /Android|iPhone|iPad|Mobile/i.test(nav.userAgent ?? "");
  if (mobile) return cores >= 8 && mem >= 6 ? 2 : 1;
  return Math.max(1, Math.min(3, Math.floor(cores / 3), Math.floor(mem / 2)));
}

/**
 * The 326 MB WebGPU model is much faster, but only worth downloading on a fast
 * connection; otherwise the 92 MB WASM model (run in parallel) is used.
 */
export function allowGpuFor(nav: {
  connection?: { saveData?: boolean; downlink?: number; effectiveType?: string };
}): boolean {
  const c = nav.connection;
  if (!c) return true; // unknown (Safari, Firefox): prefer the fast engine
  if (c.saveData) return false;
  if (c.effectiveType && c.effectiveType !== "4g") return false;
  return (c.downlink ?? 10) >= 8;
}

function spawn(isPrimary: boolean): Slot {
  const slot: Slot = {
    w: new Worker(new URL("../../workers/tts.worker.ts", import.meta.url), { type: "module" }),
    inflight: 0,
    ready: false,
  };
  slot.w.onmessage = (e: MessageEvent<Res>) => {
    const r = e.data;
    if (r.id === -1) {
      if (isPrimary && typeof r.loaded === "number" && r.total)
        progressListeners.forEach((l) => l({ loaded: r.loaded!, total: r.total! }));
      return;
    }
    const p = pending.get(r.id);
    if (!p) return;
    pending.delete(r.id);
    p.slot.inflight--;
    if (r.error) p.reject(new Error(r.error));
    else p.resolve(r);
  };
  slot.w.onerror = (e) => {
    pending.forEach((p, id) => {
      if (p.slot !== slot) return;
      p.reject(new Error(e.message || "speech engine crashed"));
      pending.delete(id);
    });
    slot.w.terminate();
    pool = pool.filter((s) => s !== slot);
    if (isPrimary) primary = null;
  };
  pool.push(slot);
  return slot;
}

function sendTo(
  slot: Slot,
  msg: Record<string, unknown>,
  transfer: Transferable[] = [],
): Promise<Res> {
  const id = ++seq;
  slot.inflight++;
  return new Promise((resolve, reject) => {
    pending.set(id, { slot, resolve, reject });
    slot.w.postMessage({ ...msg, id }, transfer);
  });
}

/** The ready worker with the least work queued. */
function pick(): Slot {
  const ready = pool.filter((s) => s.ready);
  if (!ready.length) throw new Error("The speech engine isn't loaded");
  return ready.reduce((a, b) => (b.inflight < a.inflight ? b : a));
}

export const VOICES = [
  { id: "af_heart", label: "Heart (US, warm)" },
  { id: "af_bella", label: "Bella (US)" },
  { id: "af_nicole", label: "Nicole (US, soft)" },
  { id: "am_michael", label: "Michael (US)" },
  { id: "am_fenrir", label: "Fenrir (US)" },
  { id: "bf_emma", label: "Emma (UK)" },
  { id: "bm_george", label: "George (UK)" },
] as const;

/** First-time model download progress, in bytes over all files. */
export function onModelProgress(l: (p: { loaded: number; total: number }) => void) {
  progressListeners.add(l);
  return () => progressListeners.delete(l);
}

/** How many sentences can usefully be generated at once right now. */
export function ttsParallelism(): number {
  return Math.max(1, pool.filter((s) => s.ready).length);
}

/** Loads the model (downloads once, then cached by the browser). Resolves with "webgpu" or "wasm". */
export async function loadTTS(): Promise<string> {
  if (typeof Worker === "undefined") throw new Error("Web Workers are not available");
  if (!primary) {
    const nav = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean; downlink?: number; effectiveType?: string };
    };
    const gpu = allowGpuFor(nav);
    let first = spawn(true);
    primary = sendTo(first, { type: "load", allowGpu: gpu })
      .catch(async (e) => {
        if (!gpu) throw e;
        // The GPU attempt broke this worker ("no available backend found"): start a
        // clean one that only uses WASM, which works everywhere.
        first.w.terminate();
        pool = pool.filter((s) => s !== first);
        first = spawn(true);
        return sendTo(first, { type: "load", allowGpu: false });
      })
      .then((r) => {
        first.ready = true;
        const device = r.device ?? "wasm";
        if (device === "wasm") {
          // Helpers load from the cache the first worker just filled; each joins when ready.
          for (let i = 1; i < poolSizeFor(nav); i++) {
            const s = spawn(false);
            void sendTo(s, { type: "load", allowGpu: false }).then(
              () => (s.ready = true),
              () => {
                s.w.terminate();
                pool = pool.filter((x) => x !== s);
              },
            );
          }
        }
        return device;
      });
    primary.catch(() => (primary = null));
  }
  return primary;
}

export async function speak(
  text: string,
  voice: string,
  speed = 1,
): Promise<{ samples: Float32Array; sampleRate: number }> {
  await loadTTS();
  const r = await sendTo(pick(), { type: "speak", text, voice, speed });
  return { samples: r.samples!, sampleRate: r.sampleRate! };
}

export async function encodeMp3(chunks: Float32Array[], sampleRate: number): Promise<Uint8Array> {
  await loadTTS();
  const copies = chunks.map((c) => c.slice());
  const r = await sendTo(
    pick(),
    { type: "mp3", chunks: copies, sampleRate },
    copies.map((c) => c.buffer),
  );
  return r.mp3!;
}

/** TTSEngine adapter: Kokoro in Web Workers. */
export const kokoroBrowser: TTSEngine = {
  id: "kokoro-browser",
  runsOn: "browser",
  voices: () => VOICES.map((v) => ({ ...v })),
  async *synthesize(text, voice, opts) {
    // Start every chunk now (the pool runs them side by side), hand them back in order.
    const jobs = chunkText(text).map((t) => {
      const p = speak(t, voice, opts?.speed ?? 1);
      p.catch(() => undefined); // surfaced when awaited below
      return { t, p };
    });
    for (const { t, p } of jobs) {
      const r = await p;
      yield { samples: r.samples, sampleRate: r.sampleRate, text: t } satisfies AudioChunk;
    }
  },
};
