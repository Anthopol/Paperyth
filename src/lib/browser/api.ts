"use client";

/** Typed error from our API routes. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public body: Record<string, unknown>,
  ) {
    super(message);
  }
  get retryAfter(): Date | null {
    const v = (this.body.retryAfter ?? this.body.resetsAt) as string | undefined;
    return v ? new Date(v) : null;
  }
}

export async function api<T = unknown>(url: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const res = await fetch(url, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers: init.body === undefined ? undefined : { "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal,
  });
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    body = { message: text };
  }
  if (!res.ok) {
    const issues = body.issues as { message: string }[] | undefined;
    throw new ApiError(res.status, String(body.error ?? "error"), String(issues?.[0]?.message ?? body.message ?? `Request failed (${res.status})`), body);
  }
  return body as T;
}

/** "14:05" in the user's locale. */
export function hhmm(d: Date) {
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}
