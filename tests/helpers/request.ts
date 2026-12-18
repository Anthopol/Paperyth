import { NextRequest } from "next/server";

export function req(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(new URL(url, "http://localhost:3000"), {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

export function ctx<P>(params: P) {
  return { params: Promise.resolve(params) };
}

export async function call<P>(
  handler: (r: NextRequest, c: { params: Promise<P> }) => Promise<Response>,
  method: string,
  url: string,
  body?: unknown,
  params?: P,
  headers?: Record<string, string>,
) {
  const res = await handler(req(method, url, body, headers), ctx((params ?? {}) as P));
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, body: json as Record<string, unknown> & Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}
