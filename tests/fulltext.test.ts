import { describe, expect, it } from "vitest";
import { ensureFulltext, isFetchableUrl, likelyReadablePdf, pdfText } from "@/lib/research/fulltext";
import { resetDb } from "./helpers/state";

const PDF_URL = "https://journals.example.org/article/download/1/2.pdf";

describe("open-access full text", () => {
  it("refuses private and odd addresses (no SSRF)", () => {
    for (const u of ["http://localhost/x.pdf", "http://127.0.0.1/x.pdf", "http://10.0.0.5/a.pdf", "http://192.168.1.2/a.pdf", "http://169.254.169.254/latest", "file:///etc/passwd", "ftp://x.org/a.pdf", "http://[::1]/a.pdf", "not a url"])
      expect(isFetchableUrl(u), u).toBe(false);
    expect(isFetchableUrl(PDF_URL)).toBe(true);
  });

  it("only counts links that look like readable PDFs", () => {
    expect(likelyReadablePdf(PDF_URL)).toBe(true);
    expect(likelyReadablePdf("https://journals.openedition.org/critiquedart/pdf/78098")).toBe(true);
    expect(likelyReadablePdf("https://doi.org/10.1017/s0021853725100637")).toBe(false);
    expect(likelyReadablePdf("https://core.ac.uk/download/555356165.pdf")).toBe(false);
    expect(likelyReadablePdf("https://example.org/article/view/24970")).toBe(false);
  });

  it("rejects HTML pages served instead of a PDF", async () => {
    const f = (async () => new Response("<!DOCTYPE html><html>" + "x".repeat(2000), { status: 200, headers: { "content-type": "text/html" } })) as typeof fetch;
    expect(await pdfText(PDF_URL, { fetch: f })).toBeNull();
  });

  it("rejects files over the size limit without reading them", async () => {
    const f = (async () => new Response("%PDF", { status: 200, headers: { "content-length": String(50 * 1024 * 1024) } })) as typeof fetch;
    expect(await pdfText(PDF_URL, { fetch: f })).toBeNull();
  });

  it("remembers a failed read so it isn't retried on every note", async () => {
    const db = resetDb({ papers: [{ id: "p1", oa_url: PDF_URL, has_fulltext: false, fulltext: null }] });
    let calls = 0;
    const f = (async () => (calls++, new Response("nope", { status: 403 }))) as typeof fetch;
    const now = new Date("2026-12-28T10:00:00Z");
    expect(await ensureFulltext(db as never, { id: "p1", oa_url: PDF_URL, has_fulltext: false, fulltext: null }, { fetch: f, now })).toBeNull();
    const row = db.table("papers")[0];
    expect(row.fulltext_tried_at).toBe(now.toISOString());
    expect(await ensureFulltext(db as never, { id: "p1", oa_url: PDF_URL, has_fulltext: false, fulltext: null, fulltext_tried_at: row.fulltext_tried_at as string }, { fetch: f, now })).toBeNull();
    expect(calls).toBe(1);
  });

  it("uses cached full text without downloading", async () => {
    const db = resetDb({});
    const f = (async () => {
      throw new Error("should not fetch");
    }) as typeof fetch;
    expect(await ensureFulltext(db as never, { id: "p", oa_url: PDF_URL, has_fulltext: true, fulltext: "cached text" }, { fetch: f })).toBe("cached text");
  });
});
