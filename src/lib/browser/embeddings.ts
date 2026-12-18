"use client";

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (v: number[][]) => void; reject: (e: Error) => void }>();
const progressListeners = new Set<(p: number) => void>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("../../workers/embeddings.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; vectors?: number[][]; error?: string; progress?: number }>) => {
      const { id, vectors, error, progress } = e.data;
      if (id === -1 && typeof progress === "number") {
        progressListeners.forEach((l) => l(progress));
        return;
      }
      const p = pending.get(id);
      if (!p) return;
      pending.delete(id);
      if (error || !vectors) p.reject(new Error(error ?? "embedding failed"));
      else p.resolve(vectors);
    };
    worker.onerror = (e) => {
      pending.forEach((p) => p.reject(new Error(e.message || "embedding worker crashed")));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

/** Embeds texts on the device (384-d, normalised). Rejects after `timeoutMs`. */
export function embedTexts(texts: string[], opts: { timeoutMs?: number; onModelProgress?: (pct: number) => void } = {}): Promise<number[][]> {
  if (typeof Worker === "undefined") return Promise.reject(new Error("Web Workers are not available"));
  const id = ++seq;
  if (opts.onModelProgress) progressListeners.add(opts.onModelProgress);
  return new Promise<number[][]>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error("embedding timed out"));
    }, opts.timeoutMs ?? 120_000);
    pending.set(id, {
      resolve: (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      reject: (e) => {
        clearTimeout(timer);
        reject(e);
      },
    });
    getWorker().postMessage({ id, texts });
  }).finally(() => {
    if (opts.onModelProgress) progressListeners.delete(opts.onModelProgress);
  });
}
