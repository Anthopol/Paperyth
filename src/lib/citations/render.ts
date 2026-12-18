import { marked, type Token, type Tokens } from "marked";
import { parseTokens, TOKEN_RE } from "./tokens";

/** What a citation chip needs to know about an alias. */
export type AliasInfo = {
  alias: string;
  paperId: string | null;
  documentId: string | null;
  /** "Adeyemi (2019)" */
  label: string;
  surname: string;
  year: number | null;
  abstractOnly: boolean;
  uploaded: boolean;
};

export type JSONNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: JSONNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
};

type Mark = { type: string; attrs?: Record<string, unknown> };

export function citationNode(info: AliasInfo): JSONNode {
  return {
    type: "citation",
    attrs: {
      alias: info.alias,
      paperId: info.paperId,
      documentId: info.documentId,
      label: info.label,
      abstractOnly: info.abstractOnly,
    },
  };
}

/** Splits a text run into text nodes and citation nodes. Unknown aliases are dropped (already validated). */
function textWithCitations(text: string, marks: Mark[], aliases: Map<string, AliasInfo>): JSONNode[] {
  const out: JSONNode[] = [];
  let cursor = 0;
  for (const t of parseTokens(text)) {
    const before = text.slice(cursor, t.start);
    if (before) out.push({ type: "text", text: before, ...(marks.length ? { marks } : {}) });
    for (const a of t.aliases) {
      const info = aliases.get(a);
      if (info) out.push(citationNode(info));
    }
    cursor = t.end;
  }
  const rest = text.slice(cursor);
  if (rest) out.push({ type: "text", text: rest, ...(marks.length ? { marks } : {}) });
  return out;
}

function decode(s: string) {
  return s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

function inline(tokens: Token[] | undefined, marks: Mark[], aliases: Map<string, AliasInfo>): JSONNode[] {
  const out: JSONNode[] = [];
  for (const tok of tokens ?? []) {
    switch (tok.type) {
      case "strong":
        out.push(...inline((tok as Tokens.Strong).tokens, [...marks, { type: "bold" }], aliases));
        break;
      case "em":
        out.push(...inline((tok as Tokens.Em).tokens, [...marks, { type: "italic" }], aliases));
        break;
      case "codespan":
        out.push({ type: "text", text: decode((tok as Tokens.Codespan).text), marks: [...marks, { type: "code" }] });
        break;
      case "link":
        out.push(...inline((tok as Tokens.Link).tokens, marks, aliases));
        break;
      case "br":
        out.push({ type: "hardBreak" });
        break;
      case "text":
      case "escape": {
        const t = tok as Tokens.Text;
        if (t.tokens?.length) out.push(...inline(t.tokens, marks, aliases));
        else out.push(...textWithCitations(decode(t.text), marks, aliases));
        break;
      }
      default:
        if ("text" in tok && typeof tok.text === "string") out.push(...textWithCitations(decode(tok.text), marks, aliases));
    }
  }
  // merge adjacent text nodes with identical marks
  const merged: JSONNode[] = [];
  for (const n of out) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === "text" && n.type === "text" && JSON.stringify(prev.marks ?? []) === JSON.stringify(n.marks ?? [])) prev.text += n.text!;
    else merged.push({ ...n });
  }
  return merged;
}

function block(tok: Token, aliases: Map<string, AliasInfo>): JSONNode[] {
  switch (tok.type) {
    case "paragraph": {
      const content = inline((tok as Tokens.Paragraph).tokens, [], aliases);
      return content.length ? [{ type: "paragraph", content }] : [];
    }
    case "heading": {
      const h = tok as Tokens.Heading;
      return [{ type: "heading", attrs: { level: Math.min(4, Math.max(3, h.depth + 1)) }, content: inline(h.tokens, [], aliases) }];
    }
    case "list": {
      const l = tok as Tokens.List;
      return [
        {
          type: l.ordered ? "orderedList" : "bulletList",
          ...(l.ordered ? { attrs: { start: Number(l.start) || 1 } } : {}),
          content: l.items.map((item) => {
            const inner = item.tokens.flatMap((t) => (t.type === "text" ? [{ type: "paragraph", content: inline((t as Tokens.Text).tokens ?? [t], [], aliases) }] : block(t, aliases)));
            return { type: "listItem", content: inner.length ? inner : [{ type: "paragraph" }] };
          }),
        },
      ];
    }
    case "blockquote":
      return [{ type: "blockquote", content: (tok as Tokens.Blockquote).tokens.flatMap((t) => block(t, aliases)) }];
    case "space":
    case "hr":
      return [];
    case "code":
      return [{ type: "paragraph", content: textWithCitations((tok as Tokens.Code).text, [], aliases) }];
    default:
      if ("text" in tok && typeof tok.text === "string" && tok.text.trim()) return [{ type: "paragraph", content: textWithCitations(tok.text, [], aliases) }];
      return [];
  }
}

/** Markdown (with [[P1]] tokens) → TipTap block nodes. */
export function markdownToNodes(md: string, aliases: Map<string, AliasInfo>): JSONNode[] {
  // Keep tokens intact through marked: they contain no markdown syntax except brackets.
  const tokens = marked.lexer(md.replace(TOKEN_RE, (m) => m.replace(/\[/g, "⟦").replace(/\]/g, "⟧")));
  const restore = (n: JSONNode): JSONNode => {
    if (n.type === "text" && n.text) {
      const t = n.text.replace(/⟦/g, "[").replace(/⟧/g, "]");
      return { ...n, text: t };
    }
    return n.content ? { ...n, content: n.content.flatMap(restoreAndSplit) } : n;
  };
  const restoreAndSplit = (n: JSONNode): JSONNode[] => {
    const r = restore(n);
    return r.type === "text" && r.text && r.text.includes("[[") ? textWithCitations(r.text, r.marks ?? [], aliases) : [r];
  };
  return tokens.flatMap((t) => block(t, aliases)).map(restore);
}

export type SectionInput = { heading: string; markdown: string };

/** Builds the full TipTap document: one h2 per section. */
export function buildDoc(sections: SectionInput[], aliases: Map<string, AliasInfo>): JSONNode {
  const content: JSONNode[] = [];
  for (const s of sections) {
    content.push({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: s.heading }] });
    content.push(...markdownToNodes(s.markdown, aliases));
  }
  return { type: "doc", content };
}

/* ───────── walkers ───────── */

export function walk(node: JSONNode | null | undefined, fn: (n: JSONNode) => void) {
  if (!node) return;
  fn(node);
  node.content?.forEach((c) => walk(c, fn));
}

export function docAliases(doc: JSONNode | null | undefined): Set<string> {
  const s = new Set<string>();
  walk(doc, (n) => {
    if (n.type === "citation" && typeof n.attrs?.alias === "string") s.add(n.attrs.alias);
  });
  return s;
}

type CiteStyle = "label" | "alias" | "none";

/** Plain text of a document; citations rendered as labels, aliases or dropped. */
export function docToText(doc: JSONNode | null | undefined, style: CiteStyle = "label"): string {
  if (!doc) return "";
  const blocks: string[] = [];
  const inlineText = (n: JSONNode): string => {
    if (n.type === "text") return n.text ?? "";
    if (n.type === "hardBreak") return "\n";
    if (n.type === "citation") {
      if (style === "none") return "";
      return style === "alias" ? `[[${n.attrs?.alias}]]` : `(${n.attrs?.label})`;
    }
    return (n.content ?? []).map(inlineText).join("");
  };
  const visit = (n: JSONNode) => {
    if (n.type === "paragraph" || n.type === "heading") {
      const prefix = n.type === "heading" ? "#".repeat(Number(n.attrs?.level ?? 2)) + " " : "";
      blocks.push(prefix + inlineText(n).replace(/\s+([.,;:])/g, "$1").trim());
    } else n.content?.forEach(visit);
  };
  visit(doc);
  return blocks.filter(Boolean).join("\n\n");
}

export function wordCount(text: string) {
  return (text.replace(/^#+\s.*$/gm, "").match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;
}

/** Splits a doc into chapters at h2 headings (for audio and quiz section links). */
export function docSections(doc: JSONNode | null | undefined): { heading: string; nodes: JSONNode[] }[] {
  const out: { heading: string; nodes: JSONNode[] }[] = [];
  for (const n of doc?.content ?? []) {
    if (n.type === "heading" && Number(n.attrs?.level) === 2) {
      out.push({ heading: (n.content ?? []).map((c) => c.text ?? "").join(""), nodes: [] });
    } else {
      if (!out.length) out.push({ heading: "Introduction", nodes: [] });
      out[out.length - 1].nodes.push(n);
    }
  }
  return out;
}
