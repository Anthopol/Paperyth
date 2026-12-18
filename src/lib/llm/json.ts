import type { ZodType, z } from "zod";

/** Pulls a JSON value out of model text (strips code fences / leading prose). */
export function extractJson(text: string): unknown {
  let t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  try {
    return JSON.parse(t);
  } catch {
    const starts = [t.indexOf("{"), t.indexOf("[")].filter((i) => i >= 0);
    if (!starts.length) throw new Error("No JSON found in the response");
    const start = Math.min(...starts);
    const end = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"));
    if (end <= start) throw new Error("No JSON found in the response");
    return JSON.parse(t.slice(start, end + 1));
  }
}

export type ParseOutcome<T> = { ok: true; data: T } | { ok: false; error: string };

export function parseWithSchema<S extends ZodType>(text: string, schema: S): ParseOutcome<z.infer<S>> {
  let raw: unknown;
  try {
    raw = extractJson(text);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const r = schema.safeParse(raw);
  if (r.success) return { ok: true, data: r.data };
  return {
    ok: false,
    error: r.error.issues
      .slice(0, 8)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; "),
  };
}
