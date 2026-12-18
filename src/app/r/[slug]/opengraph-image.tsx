import { ImageResponse } from "next/og";
import { loadPublic } from "@/features/sharing/load-public";

export const alt = "A Paperyth synthesis";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Social card: title, author and paper count on the paper-and-ink palette. */
export default async function OG({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await loadPublic(slug);
  const title = p?.title ?? "Paperyth";
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#f7f3ea", color: "#1d1a16", fontFamily: "serif" }}>
        <div style={{ display: "flex", fontFamily: "monospace", fontSize: 26, letterSpacing: 2, color: "#8a5a2b" }}>PAPERYTH · SYNTHESIS</div>
        <div style={{ display: "flex", fontSize: title.length > 70 ? 52 : 64, lineHeight: 1.15 }}>{title.length > 120 ? `${title.slice(0, 118)}…` : title}</div>
        <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "monospace", fontSize: 24, color: "#5b554c" }}>
          <span>{p ? `by ${p.author}` : ""}</span>
          <span>{p ? `${p.references.length} papers · ${p.wordCount.toLocaleString("en")} words` : ""}</span>
        </div>
      </div>
    ),
    size,
  );
}
