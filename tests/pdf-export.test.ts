import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { SynthesisPdf, pdfSafe, type PdfInput } from "@/features/pdf/synthesis-pdf";

const longUrl = "https://example.org/" + "a".repeat(180);
const input: PdfInput = {
  title: "Murals – “public” memory… in 中文 and emoji 🎨",
  author: "Tester",
  date: "2026-12-28",
  topic: "murals",
  yearFrom: null,
  yearTo: null,
  level: "graduate",
  commentary: null,
  commentaryPosition: "top",
  references: [
    {
      alias: "P1",
      label: "Doe 2020",
      title: "A paper",
      authors: [{ name: "Doe" }],
      year: 2020,
      venue: null,
      doi: null,
      url: longUrl,
      abstractOnly: true,
      uploaded: false,
    },
  ],
  doc: {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Intro" }] },
      {
        type: "paragraph",
        content: [
          { type: "text", text: `See ${longUrl} and\u200b soft\u00adhyphen ${"word ".repeat(60)}` },
          { type: "citation", attrs: { alias: "P1", label: "Doe 2020", abstractOnly: true } },
        ],
      },
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "item ".repeat(400) }] },
            ],
          },
        ],
      },
    ],
  },
};

describe("PDF export", () => {
  it("cleans text the built-in fonts can't lay out", () => {
    const out = pdfSafe(`a\u200bb\u00adc “q” – ok… 中 ${"x".repeat(70)}`);
    expect(out).toContain("abc “q” – ok… ?");
    expect(out.split(" ").every((w) => w.length <= 40)).toBe(true);
  });

  it("renders long URLs, odd characters and a long list item without crashing", async () => {
    const buf = await renderToBuffer(
      createElement(SynthesisPdf, { input }) as Parameters<typeof renderToBuffer>[0],
    );
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
  }, 30_000);
});
