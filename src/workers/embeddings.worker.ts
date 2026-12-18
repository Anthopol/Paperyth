/// <reference lib="webworker" />
/**
 * Embeddings worker: Xenova/all-MiniLM-L6-v2 (quantized, 384-d) via Transformers.js.
 * The model downloads once, then the browser caches it.
 */
import { pipeline, env, type FeatureExtractionPipeline } from "@huggingface/transformers";

env.allowLocalModels = false;

type Req = { id: number; texts: string[] };
type Res = { id: number; vectors?: number[][]; error?: string; progress?: number };

let extractor: Promise<FeatureExtractionPipeline> | null = null;

function load() {
  if (!extractor) {
    extractor = pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", {
      dtype: "q8",
      progress_callback: (p: { status?: string; progress?: number }) => {
        if (p.status === "progress" && typeof p.progress === "number") {
          (self as unknown as Worker).postMessage({ id: -1, progress: p.progress } satisfies Res);
        }
      },
    }) as Promise<FeatureExtractionPipeline>;
  }
  return extractor;
}

self.onmessage = async (e: MessageEvent<Req>) => {
  const { id, texts } = e.data;
  try {
    const model = await load();
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += 16) {
      const batch = texts.slice(i, i + 16);
      const out = await model(batch, { pooling: "mean", normalize: true });
      const list = out.tolist() as number[][];
      vectors.push(...list);
    }
    (self as unknown as Worker).postMessage({ id, vectors } satisfies Res);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: (err as Error).message } satisfies Res);
  }
};
