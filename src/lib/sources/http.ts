/** GET JSON with retries on 429/5xx/network errors (exponential backoff). */
export type Sleep = (ms: number) => Promise<void>;
export const realSleep: Sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class SourceError extends Error {
  constructor(
    message: string,
    public status: number | null,
  ) {
    super(message);
  }
}

export async function getJson<T>(
  url: string,
  opts: { headers?: Record<string, string>; retries?: number; sleep?: Sleep; timeoutMs?: number } = {},
): Promise<T> {
  const retries = opts.retries ?? 3;
  const sleep = opts.sleep ?? realSleep;
  let lastErr: SourceError | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 20_000);
    try {
      const res = await fetch(url, { headers: { accept: "application/json", ...(opts.headers ?? {}) }, signal: ctrl.signal });
      if (res.ok) return (await res.json()) as T;
      lastErr = new SourceError(`HTTP ${res.status} for ${url.split("?")[0]}`, res.status);
      if (res.status !== 429 && res.status < 500) throw lastErr;
      const ra = Number(res.headers.get("retry-after"));
      await sleep(!Number.isNaN(ra) && ra > 0 ? Math.min(ra * 1000, 10_000) : 500 * 2 ** attempt);
    } catch (e) {
      if (e instanceof SourceError && e.status !== null && e.status !== 429 && e.status < 500) throw e;
      lastErr = e instanceof SourceError ? e : new SourceError(`network: ${(e as Error).message}`, null);
      if (attempt < retries) await sleep(500 * 2 ** attempt);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr ?? new SourceError("request failed", null);
}
