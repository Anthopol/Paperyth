import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { SynthesisPdf, type PdfInput } from "@/features/pdf/synthesis-pdf";
const base: Omit<PdfInput, "doc"> = {
  title: "T",
  author: "A",
  date: "d",
  topic: "t",
  yearFrom: null,
  yearTo: null,
  level: "l",
  commentary: null,
  commentaryPosition: "top",
  references: [],
};
const t = (text: string) => ({ type: "text", text });
const cases: Record<string, unknown[]> = {
  hugeListItem: [
    {
      type: "bulletList",
      content: [
        { type: "listItem", content: [{ type: "paragraph", content: [t("item ".repeat(3000))] }] },
      ],
    },
  ],
  emptyPara: [{ type: "paragraph" }, { type: "paragraph", content: [t("")] }],
  spacesPara: [{ type: "paragraph", content: [t("     ")] }],
  emptyHeading: [{ type: "heading", attrs: { level: 2 } }],
  newlines: [{ type: "paragraph", content: [t("a\n\nb\n")] }],
  tabs: [{ type: "paragraph", content: [t("a\tb\t\tc " + "x ".repeat(50))] }],
  hardBreakOnly: [{ type: "paragraph", content: [{ type: "hardBreak" }] }],
  nestedList: [
    {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [
            { type: "paragraph", content: [t("x")] },
            {
              type: "bulletList",
              content: [
                {
                  type: "listItem",
                  content: [{ type: "paragraph", content: [t("y ".repeat(2000))] }],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
  longQuote: [
    { type: "blockquote", content: [{ type: "paragraph", content: [t("q ".repeat(3000))] }] },
  ],
  // 20+ pages: used to crash with "unsupported number: -1.0182602728687672e+22" (footer line height grew per page).
  longDoc: Array.from({ length: 80 }, (_, i) =>
    i % 6 === 0
      ? { type: "heading", attrs: { level: 2 }, content: [t("Heading number " + i)] }
      : {
          type: "paragraph",
          content: [
            t("Lorem ipsum dolor sit amet, consectetur adipiscing elit. ".repeat(8)),
            {
              type: "citation",
              attrs: { alias: "P1", label: "Doe et al. 2020", abstractOnly: true },
            },
            t(" more text with ~marks~ "),
            { type: "text", text: "bold", marks: [{ type: "bold" }] },
            t(". "),
          ],
        },
  ),
  emoji: [
    { type: "paragraph", content: [t("Art 🎨 and ✨ sparkle 中文 العربية " + "word ".repeat(40))] },
  ],
  code: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "x".repeat(5), marks: [{ type: "code" }] },
        t(" y ".repeat(60)),
      ],
    },
  ],
};
describe("PDF export edge cases (each renders)", () => {
  for (const [name, content] of Object.entries(cases))
    it(
      name,
      async () => {
        const buf = await renderToBuffer(
          createElement(SynthesisPdf, {
            input: { ...base, doc: { type: "doc", content } as PdfInput["doc"] },
          }) as Parameters<typeof renderToBuffer>[0],
        );
        expect(buf.length).toBeGreaterThan(0);
      },
      60_000,
    );
});
