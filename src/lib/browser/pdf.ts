"use client";

export type ExtractedPdf = { text: string; pages: number; title: string | null; author: string | null; year: number | null };

/** Extracts text from a PDF in the browser (pdf.js parser runs in a Web Worker). */
export async function extractPdfText(file: File, onProgress?: (page: number, total: number) => void): Promise<ExtractedPdf> {
  const pdfjs = await import("pdfjs-dist");
  if (!pdfjs.GlobalWorkerOptions.workerPort) {
    pdfjs.GlobalWorkerOptions.workerPort = new Worker(new URL("../../workers/pdf.worker.ts", import.meta.url), { type: "module" });
  }
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;
  const parts: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let line = "";
    for (const item of content.items as { str?: string; hasEOL?: boolean }[]) {
      if (typeof item.str !== "string") continue;
      line += item.str;
      if (item.hasEOL) {
        parts.push(line);
        line = "";
      } else line += " ";
    }
    if (line.trim()) parts.push(line);
    parts.push("");
    onProgress?.(i, doc.numPages);
  }
  const meta = (await doc.getMetadata().catch(() => null)) as { info?: { Title?: string; Author?: string; CreationDate?: string } } | null;
  const text = parts
    .join("\n")
    .replace(/[ \t]+/g, " ")
    .replace(/-\n(\p{Ll})/gu, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const yearMatch = meta?.info?.CreationDate?.match(/D:(\d{4})/);
  const pages = doc.numPages;
  await task.destroy();
  return {
    text,
    pages,
    title: meta?.info?.Title?.trim() || null,
    author: meta?.info?.Author?.trim() || null,
    year: yearMatch ? Number(yearMatch[1]) : null,
  };
}
