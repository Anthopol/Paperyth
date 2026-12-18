import { vi } from "vitest";

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;

/** Replaces global fetch for one test. Unmatched URLs fail loudly (tests never hit the network). */
export function mockFetch(handler: Handler) {
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    return handler(url, init);
  });
  globalThis.fetch = fn as unknown as typeof fetch;
  return fn;
}

export function jsonResponse(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });
}
