"use client";

import type { AudioChunk, TTSEngine } from "./types";
import { chunkText } from "@/lib/audio/narration";

type Res = { id: number; error?: string; progress?: number; device?: string; samples?: Float32Array; sampleRate?: number; mp3?: Uint8Array };

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (r: Res) => void; reject: (e: Error) => void }>();
const progressListeners = new Set<(p: number) => void>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("../../workers/tts.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<Res>) => {
      const r = e.data;
      if (r.id === -1 && typeof r.progress === "number") return progressListeners.forEach((l) => l(r.progress!));
      const p = pending.get(r.id);
      if (!p) return;
      pending.delete(r.id);
      if (r.error) p.reject(new Error(r.error));
      else p.resolve(r);
    };
    worker.onerror = (e) => {
      pending.forEach((p) => p.reject(new Error(e.message || "speech engine crashed")));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

function send(msg: Record<string, unknown>, transfer: Transferable[] = []): Promise<Res> {
  if (typeof Worker === "undefined") return Promise.reject(new Error("Web Workers are not available"));
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ ...msg, id }, transfer);
  });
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

export function onModelProgress(l: (pct: number) => void) {
  progressListeners.add(l);
  return () => progressListeners.delete(l);
}

/** Loads the model (downloads once, then cached by the browser). Resolves with "webgpu" or "wasm". */
export async function loadTTS(): Promise<string> {
  return (await send({ type: "load" })).device ?? "wasm";
}

export async function speak(text: string, voice: string, speed = 1): Promise<{ samples: Float32Array; sampleRate: number }> {
  const r = await send({ type: "speak", text, voice, speed });
  return { samples: r.samples!, sampleRate: r.sampleRate! };
}

export async function encodeMp3(chunks: Float32Array[], sampleRate: number): Promise<Uint8Array> {
  const copies = chunks.map((c) => c.slice());
  const r = await send({ type: "mp3", chunks: copies, sampleRate }, copies.map((c) => c.buffer));
  return r.mp3!;
}

/** TTSEngine adapter: Kokoro in a Web Worker. */
export const kokoroBrowser: TTSEngine = {
  id: "kokoro-browser",
  runsOn: "browser",
  voices: () => VOICES.map((v) => ({ ...v })),
  async *synthesize(text, voice, opts) {
    for (const t of chunkText(text)) {
      const r = await speak(t, voice, opts?.speed ?? 1);
      yield { samples: r.samples, sampleRate: r.sampleRate, text: t } satisfies AudioChunk;
    }
  },
};
