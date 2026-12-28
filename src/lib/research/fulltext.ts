import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { trimFulltext } from "@/lib/sources/core";

/**
 * Full text for open-access papers. CORE no longer returns full text in its API,
 * only links to PDFs, so Paperyth downloads the open-access PDF once, extracts
 * its text and caches it in `papers` for every user. (A deliberate exception to
 * "PDF parsing runs on the device": the shared cache must only ever hold text
 * the server fetched itself. Decided with Francis, 2026-12-28.)
 */

export const PDF_MAX_BYTES = 15 * 1024 * 1024;
export const PDF_TIMEOUT_MS = 12_000;
/** A paper whose PDF couldn't be read isn't tried again for this long. */
export const RETRY_AFTER_MS = 7 * 86_400_000;

/** Only public http(s) hosts: no localhost, private or link-local addresses (no SSRF). Exported for tests. */
export function isFetchableUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h.endsWith(".local")) return false;
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return false;
  if (h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80")) return false;
  return true;
}

/** Hosts that refuse automated PDF downloads (checked 2026-12-28); trying them only wastes time. */
const BLOCKED_HOSTS = ["core.ac.uk", "www.cambridge.org"];

/**
 * A link that most likely is a readable PDF (not a publisher landing page, not a
 * host that blocks downloads). Used to prefer open-access papers when ranking.
 */
export function likelyReadablePdf(raw: string | null | undefined): boolean {
  if (!isFetchableUrl(raw)) return false;
  const u = new URL(raw!);
  if (BLOCKED_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`))) return false;
  if (u.hostname === "doi.org" || u.hostname === "dx.doi.org") return false;
  return /\.pdf($|[?#])|\/pdf(\/|$)|\/download\/|[?&](download|format)=pdf/i.test(u.pathname + u.search);
}

async function readCapped(res: Response, max: number): Promise<Uint8Array | null> {
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > max) return null;
  if (!res.body) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Downloads a PDF and returns its cleaned text, or null (not a PDF, too big, too slow, unreadable, too short). */
export async function pdfText(url: string, opts: { fetch?: typeof fetch; timeoutMs?: number } = {}): Promise<string | null> {
  if (!isFetchableUrl(url)) return null;
  const f = opts.fetch ?? fetch;
  try {
    const res = await f(url, {
      headers: { accept: "application/pdf,*/*;q=0.5", "user-agent": "Paperyth/1.0 (open-access reader)" },
      redirect: "follow",
      signal: AbortSignal.timeout(opts.timeoutMs ?? PDF_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const bytes = await readCapped(res, PDF_MAX_BYTES);
    if (!bytes || bytes.length < 1024) return null;
    // "%PDF" magic: landing pages and paywalls come back as HTML.
    if (!(bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) return null;
    const { extractText, getDocumentProxy } = await import("unpdf");
    const doc = await getDocumentProxy(bytes);
    const { text } = await extractText(doc, { mergePages: true });
    return trimFulltext(Array.isArray(text) ? text.join("\n") : text);
  } catch {
    return null;
  }
}

type PaperRow = { id: string; oa_url: string | null; has_fulltext: boolean; fulltext: string | null; fulltext_tried_at?: string | null };

/**
 * Makes sure an open-access paper has its full text (once, shared by everyone).
 * Returns the text to use, or null when only the abstract is available.
 */
export async function ensureFulltext(admin: SupabaseClient, paper: PaperRow, opts: { fetch?: typeof fetch; now?: Date; timeoutMs?: number } = {}): Promise<string | null> {
  if (paper.has_fulltext && paper.fulltext) return paper.fulltext;
  if (!likelyReadablePdf(paper.oa_url)) return null;
  const now = opts.now ?? new Date();
  if (paper.fulltext_tried_at && now.getTime() - new Date(paper.fulltext_tried_at).getTime() < RETRY_AFTER_MS) return null;
  const text = await pdfText(paper.oa_url!, { fetch: opts.fetch, timeoutMs: opts.timeoutMs });
  const found = text ? { has_fulltext: true, fulltext: text } : {};
  const { error } = await admin.from("papers").update({ ...found, fulltext_tried_at: now.toISOString() }).eq("id", paper.id);
  // Before migration 0003 the column doesn't exist: still save the text.
  if (error && text) await admin.from("papers").update(found).eq("id", paper.id);
  return text;
}
