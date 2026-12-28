/// <reference lib="webworker" />
/**
 * Text-to-speech on the device: Kokoro-82M (ONNX) via kokoro-js. WebGPU when
 * the page allows it, otherwise WASM. Also encodes finished audio to MP3
 * (lamejs). Several of these workers can run side by side (see kokoro-browser.ts).
 */
import { KokoroTTS } from "kokoro-js";
import { Mp3Encoder } from "@breezystack/lamejs";
import { floatTo16 } from "../lib/audio/pcm";

type Req =
  | { id: number; type: "load"; allowGpu?: boolean }
  | { id: number; type: "speak"; text: string; voice: string; speed?: number }
  | { id: number; type: "mp3"; chunks: Float32Array[]; sampleRate: number; kbps?: number };

const post = (m: unknown, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(m, transfer);

let model: Promise<{ tts: KokoroTTS; device: string }> | null = null;

async function gpuAdapterAvailable(): Promise<boolean> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (!gpu) return false;
  try {
    return Boolean(
      await Promise.race([
        gpu.requestAdapter(),
        new Promise((r) => setTimeout(() => r(null), 3000)),
      ]),
    );
  } catch {
    return false;
  }
}

function load(allowGpu: boolean) {
  if (!model) {
    // One overall figure across all model files (bytes), not a counter per file.
    const files = new Map<string, { loaded: number; total: number }>();
    let last = 0;
    const progress_callback = (p: {
      status?: string;
      file?: string;
      loaded?: number;
      total?: number;
    }) => {
      if (p.status !== "progress" || !p.file || !p.total) return;
      files.set(p.file, { loaded: p.loaded ?? 0, total: p.total });
      const now = Date.now();
      if (now - last < 150) return; // keep the UI calm
      last = now;
      let loaded = 0;
      let total = 0;
      files.forEach((f) => ((loaded += f.loaded), (total += f.total)));
      post({ id: -1, loaded, total });
    };
    const id = "onnx-community/Kokoro-82M-v1.0-ONNX";
    model = (async () => {
      // Ask for an adapter first: "navigator.gpu" exists on many machines whose GPU is
      // blocked, and a failed WebGPU session can leave the ONNX runtime unusable.
      if (allowGpu && (await gpuAdapterAvailable())) {
        try {
          return {
            tts: await KokoroTTS.from_pretrained(id, {
              dtype: "fp32",
              device: "webgpu",
              progress_callback,
            }),
            device: "webgpu",
          };
        } catch {
          // fall through to WASM
        }
      }
      return {
        tts: await KokoroTTS.from_pretrained(id, {
          dtype: "q8",
          device: "wasm",
          progress_callback,
        }),
        device: "wasm",
      };
    })();
    model.catch(() => (model = null));
  }
  return model;
}

function mp3(chunks: Float32Array[], sampleRate: number, kbps = 64): Uint8Array {
  const enc = new Mp3Encoder(1, sampleRate, kbps);
  const parts: Uint8Array[] = [];
  const BLOCK = 1152 * 8;
  for (const c of chunks) {
    const pcm = floatTo16(c);
    for (let i = 0; i < pcm.length; i += BLOCK) {
      const out = enc.encodeBuffer(pcm.subarray(i, i + BLOCK));
      if (out.length) parts.push(out);
    }
  }
  const end = enc.flush();
  if (end.length) parts.push(end);
  const total = parts.reduce((s, p) => s + p.length, 0);
  const all = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    all.set(p, o);
    o += p.length;
  }
  return all;
}

self.onmessage = async (e: MessageEvent<Req>) => {
  const m = e.data;
  try {
    if (m.type === "load") {
      const { device } = await load(m.allowGpu !== false);
      post({ id: m.id, device });
    } else if (m.type === "speak") {
      const { tts } = await load(false);
      const audio = await tts.generate(m.text, {
        voice: m.voice as "af_heart",
        speed: m.speed ?? 1,
      }); // any Kokoro voice id from the UI list
      const samples = audio.audio as Float32Array;
      post({ id: m.id, samples, sampleRate: audio.sampling_rate }, [samples.buffer]);
    } else if (m.type === "mp3") {
      const bytes = mp3(m.chunks, m.sampleRate, m.kbps);
      post({ id: m.id, mp3: bytes }, [bytes.buffer]);
    }
  } catch (err) {
    post({ id: m.id, error: (err as Error).message || "speech failed" });
  }
};
