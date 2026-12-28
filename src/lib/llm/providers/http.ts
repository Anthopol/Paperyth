import { ProviderError } from "../types";

const TIMEOUT_MS = 55_000;

export function retryAfterMs(res: Response): number | undefined {
  const h = res.headers.get("retry-after");
  if (!h) return undefined;
  const secs = Number(h);
  if (!Number.isNaN(secs)) return secs * 1000;
  const date = Date.parse(h);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

/** fetch with a timeout; maps HTTP errors to ProviderError. */
export async function postJson(url: string, body: unknown, headers: Record<string, string>, signal?: AbortSignal) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  signal?.addEventListener("abort", () => ctrl.abort());
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    if (signal?.aborted) throw new ProviderError("timeout: the model took too long", 408, true);
    throw new ProviderError(`network: ${(e as Error).message}`, null, true);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const retryable = res.status === 429 || res.status >= 500 || res.status === 408;
    throw new ProviderError(`HTTP ${res.status}: ${text.slice(0, 300)}`, res.status, retryable, retryAfterMs(res));
  }
  return (await res.json()) as unknown;
}
