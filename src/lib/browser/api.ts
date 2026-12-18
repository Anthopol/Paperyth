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
    const code = String(body.error ?? "error");
    const message = code === "limit_reached" ? limitMessage(body) : String(issues?.[0]?.message ?? body.message ?? `Request failed (${res.status})`);
    throw new ApiError(res.status, code, message, body);
  }
  return body as T;
}

/** "14:05" in the user's locale. */
export function hhmm(d: Date) {
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

const LIMIT_LABELS: Record<string, string> = {
  syntheses_per_day: "today's research limit",
  syntheses_per_month: "this month's research limit",
  quiz_generations_per_day: "today's quiz limit",
  uploads_per_month: "this month's upload limit",
  ai_requests_per_day: "today's AI allowance",
};

/** "You've reached today's research limit (3). It resets at 01:00." */
export function limitMessage(body: Record<string, unknown>, now = new Date()) {
  const label = LIMIT_LABELS[String(body.key)] ?? "a plan limit";
  const lim = typeof body.limit === "number" ? ` (${body.limit})` : "";
  const at = typeof body.resetsAt === "string" ? new Date(body.resetsAt) : null;
  let when = "";
  if (at && !Number.isNaN(at.getTime())) {
    const sameDay = at.toDateString() === now.toDateString();
    when = sameDay ? ` It resets at ${hhmm(at)}.` : ` It resets ${at.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })} at ${hhmm(at)}.`;
  }
  return `You've reached ${label}${lim}.${when}${body.upgrade ? " Upgrade for more." : ""}`;
}
