import { Document, Link, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import type { JSONNode } from "@/lib/citations/render";

/**
 * Print-ready academic layout: title page, commentary (where the owner put it),
 * sections, numbered references with DOIs/links and abstract-only marks.
 * Uses the built-in PDF fonts (Times, Helvetica, Courier): no font downloads.
 */
export type PdfReference = {
  alias: string;
  label: string;
  title: string;
  authors: { name: string }[];
  year: number | null;
  venue: string | null;
  doi: string | null;
  url: string | null;
  abstractOnly: boolean;
  uploaded: boolean;
};
export type PdfInput = {
  title: string;
  author: string;
  date: string;
  topic: string;
  yearFrom: number | null;
  yearTo: number | null;
  level: string;
  doc: JSONNode;
  commentary: JSONNode | null;
  commentaryPosition: "top" | "bottom";
  references: PdfReference[];
};

const s = StyleSheet.create({
  page: {
    paddingTop: 64,
    paddingBottom: 64,
    paddingHorizontal: 68,
    fontFamily: "Times-Roman",
    fontSize: 11.5,
    color: "#1d1a16",
  },
  // Line height lives here, not on the page: react-pdf re-applies an inherited unitless
  // line height to the repeating footer on every page, so it grows x8 per page until
  // the PDF writer rejects the number ("unsupported number: -1e+22").
  body: { lineHeight: 1.5 },
  titlePage: {
    paddingHorizontal: 68,
    paddingVertical: 120,
    fontFamily: "Times-Roman",
    color: "#1d1a16",
    justifyContent: "space-between",
  },
  kicker: {
    fontFamily: "Courier",
    fontSize: 9,
    letterSpacing: 1.5,
    color: "#8a5a2b",
    textTransform: "uppercase",
  },
  title: { fontFamily: "Times-Bold", fontSize: 28, lineHeight: 1.2, marginTop: 18 },
  meta: { fontFamily: "Courier", fontSize: 9, color: "#5b554c", lineHeight: 1.6 },
  h2: { fontFamily: "Helvetica-Bold", fontSize: 13, marginTop: 18, marginBottom: 6 },
  h3: { fontFamily: "Helvetica-Bold", fontSize: 11.5, marginTop: 12, marginBottom: 4 },
  p: { marginBottom: 8, textAlign: "justify" },
  li: { flexDirection: "row", marginBottom: 4 },
  bullet: { width: 14 },
  quote: {
    marginLeft: 16,
    paddingLeft: 8,
    borderLeftWidth: 1,
    borderLeftColor: "#b9b2a6",
    color: "#4a453e",
  },
  commentary: {
    borderWidth: 0.6,
    borderColor: "#b9b2a6",
    borderStyle: "dashed",
    padding: 12,
    marginBottom: 16,
  },
  ref: { flexDirection: "row", marginBottom: 6, fontSize: 10.5, lineHeight: 1.4 },
  refNum: { width: 26, fontFamily: "Courier", fontSize: 9, color: "#5b554c", paddingTop: 1 },
  footer: {
    position: "absolute",
    bottom: 30,
    left: 68,
    right: 68,
    flexDirection: "row",
    justifyContent: "space-between",
    fontFamily: "Courier",
    fontSize: 8,
    color: "#8b847a",
  },
  link: { color: "#1d1a16", textDecoration: "none" },
});

type Ctx = { numbers: Map<string, number>; safe: boolean };

/**
 * The built-in PDF fonts only cover Latin text, and invisible characters (zero-width
 * spaces, soft hyphens, odd spaces) break react-pdf's line maths. Long unbroken runs
 * (URLs, DOIs) get break points so a justified line never needs a negative gap.
 */
export function pdfSafe(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[\u00AD\u200B-\u200F\u2028-\u202F\u2060-\u206F\uFEFF]/g, (c) =>
      c === "\u202F" ? " " : "",
    )
    .replace(/[\u00A0\u2000-\u200A\u3000]/g, " ")
    .replace(/[\u2032]/g, "'")
    .replace(/[\u2033]/g, '"')
    .replace(/[\u2012\u2015\u2212]/g, "-")
    .replace(
      /[^\t\n\x20-\x7E\u00A1-\u00FF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u0192\u2013\u2014\u2018-\u201E\u2020-\u2022\u2026\u2030\u2039\u203A\u02C6\u02DC\u20AC\u2122]/g,
      "?",
    )
    .replace(/\S{40,}/g, (w) => w.replace(/(.{30})/g, "$1 "));
}

function inline(nodes: JSONNode[] | undefined, ctx: Ctx): ReactNode[] {
  return (nodes ?? []).map((n, i) => {
    if (n.type === "text") {
      const m = new Set((n.marks ?? []).map((x) => x.type));
      const font =
        m.has("bold") && m.has("italic")
          ? "Times-BoldItalic"
          : m.has("bold")
            ? "Times-Bold"
            : m.has("italic")
              ? "Times-Italic"
              : undefined;
      return (
        <Text
          key={i}
          style={{
            ...(font ? { fontFamily: font } : {}),
            ...(m.has("strike") ? { textDecoration: "line-through" } : {}),
            ...(m.has("underline") ? { textDecoration: "underline" } : {}),
            ...(m.has("code") ? { fontFamily: "Courier", fontSize: 10 } : {}),
          }}
        >
          {pdfSafe(n.text ?? "")}
        </Text>
      );
    }
    if (n.type === "hardBreak") return <Text key={i}>{"\n"}</Text>;
    if (n.type === "citation") {
      const a = (n.attrs ?? {}) as { alias?: string; label?: string; abstractOnly?: boolean };
      const num = a.alias ? ctx.numbers.get(a.alias) : undefined;
      return (
        <Text key={i}>{` (${a.label}${num ? ` [${num}]` : ""}${a.abstractOnly ? "†" : ""})`}</Text>
      );
    }
    return <Text key={i}>{inline(n.content, ctx)}</Text>;
  });
}

function blocks(nodes: JSONNode[] | undefined, ctx: Ctx, depth = 0): ReactNode[] {
  return (nodes ?? []).map((n, i) => {
    switch (n.type) {
      case "heading":
        return (
          <Text key={i} style={Number(n.attrs?.level) <= 2 ? s.h2 : s.h3} minPresenceAhead={40}>
            {inline(n.content, ctx)}
          </Text>
        );
      case "paragraph":
        return (
          <Text key={i} style={ctx.safe ? [s.p, { textAlign: "left" }] : s.p}>
            {inline(n.content, ctx)}
          </Text>
        );
      case "bulletList":
      case "orderedList":
        return (
          <View key={i} style={{ marginBottom: 6, marginLeft: depth * 12 }}>
            {(n.content ?? []).map((li, k) => (
              <View key={k} style={s.li}>
                <Text style={s.bullet}>
                  {n.type === "orderedList" ? `${(Number(n.attrs?.start) || 1) + k}.` : "•"}
                </Text>
                <View style={{ flex: 1 }}>{blocks(li.content, ctx, depth + 1)}</View>
              </View>
            ))}
          </View>
        );
      case "blockquote":
        return (
          <View key={i} style={s.quote}>
            {blocks(n.content, ctx, depth)}
          </View>
        );
      case "horizontalRule":
        return (
          <View
            key={i}
            style={{ borderBottomWidth: 0.5, borderBottomColor: "#b9b2a6", marginVertical: 10 }}
          />
        );
      default:
        return n.content ? <View key={i}>{blocks(n.content, ctx, depth)}</View> : null;
    }
  });
}

function authors(list: { name: string }[]) {
  const names = list.map((a) => a.name).filter(Boolean);
  if (!names.length) return "Unknown";
  return names.length > 6 ? `${names.slice(0, 6).join(", ")} et al.` : names.join(", ");
}

export function SynthesisPdf({ input, safe = false }: { input: PdfInput; safe?: boolean }) {
  const refs = [...input.references].sort(
    (a, b) =>
      (a.authors[0]?.name ?? a.title).localeCompare(b.authors[0]?.name ?? b.title) ||
      (a.year ?? 0) - (b.year ?? 0),
  );
  const ctx: Ctx = { numbers: new Map(refs.map((r, i) => [r.alias, i + 1])), safe };
  const range =
    input.yearFrom || input.yearTo
      ? `${input.yearFrom ?? "…"}–${input.yearTo ?? "…"}`
      : "any period";
  const footer = (
    <View style={s.footer} fixed>
      <Text>{pdfSafe(input.title.length > 70 ? `${input.title.slice(0, 68)}…` : input.title)}</Text>
      <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
    </View>
  );
  const commentary = input.commentary ? (
    <View style={s.commentary} wrap>
      <Text style={[s.kicker, { marginBottom: 6 }]}>Researcher&apos;s commentary</Text>
      {blocks(input.commentary.content, ctx)}
    </View>
  ) : null;
  return (
    <Document
      title={input.title}
      author={input.author}
      subject={input.topic}
      creator="Paperyth"
      producer="Paperyth"
    >
      <Page size="A4" style={s.titlePage}>
        <View>
          <Text style={s.kicker}>Paperyth · research synthesis</Text>
          <Text style={s.title}>{pdfSafe(input.title)}</Text>
        </View>
        <View>
          <Text style={{ fontSize: 13, marginBottom: 14 }}>{pdfSafe(input.author)}</Text>
          <Text style={s.meta}>date {input.date}</Text>
          <Text style={s.meta}>topic {pdfSafe(input.topic)}</Text>
          <Text style={s.meta}>period {range}</Text>
          <Text style={s.meta}>level {input.level}</Text>
          <Text style={s.meta}>sources {refs.length} papers</Text>
        </View>
      </Page>
      <Page size="A4" style={s.page}>
        <View style={s.body}>
          {input.commentaryPosition === "top" && commentary}
          {blocks(input.doc.content, ctx)}
          {input.commentaryPosition === "bottom" && commentary}
        </View>
        {footer}
      </Page>
      <Page size="A4" style={s.page}>
        <View style={s.body}>
          <Text style={s.h2}>References</Text>
          {refs.map((r, i) => (
            <View key={r.alias} style={s.ref} wrap={false}>
              <Text style={s.refNum}>[{i + 1}]</Text>
              <Text style={{ flex: 1 }}>
                {pdfSafe(authors(r.authors))} ({r.year ?? "n.d."}).{" "}
                <Text style={{ fontFamily: "Times-Italic" }}>{pdfSafe(r.title)}</Text>
                {r.venue ? `. ${pdfSafe(r.venue)}` : ""}.{r.abstractOnly ? " †" : ""}
                {r.uploaded ? " (the researcher's own document)" : ""}
                {r.doi ? (
                  <Link src={`https://doi.org/${r.doi}`} style={s.link}>
                    {` https://doi.org/${r.doi}`}
                  </Link>
                ) : r.url ? (
                  <Link src={r.url} style={s.link}>{` ${r.url}`}</Link>
                ) : null}
              </Text>
            </View>
          ))}
          <Text style={[s.meta, { marginTop: 12 }]}>† read from the abstract only.</Text>
        </View>
        {footer}
      </Page>
    </Document>
  );
}

/** Renders justified first; if the layout engine chokes on a line, renders again left-aligned. */
export async function renderPdf(input: PdfInput): Promise<Blob> {
  try {
    return await pdf(<SynthesisPdf input={input} />).toBlob();
  } catch (e) {
    console.warn("pdf: justified layout failed, retrying in safe mode", e);
    return pdf(<SynthesisPdf input={input} safe />).toBlob();
  }
}
