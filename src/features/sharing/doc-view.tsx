import type { ReactNode } from "react";
import type { JSONNode } from "@/lib/citations/render";

/**
 * Renders a synthesis doc as plain React on the server (public pages ship no
 * editor JavaScript). Citations link to the reference list on the same page.
 */
function marks(node: JSONNode, children: ReactNode, key: string | number): ReactNode {
  let out = children;
  for (const m of node.marks ?? []) {
    if (m.type === "bold") out = <strong key={key}>{out}</strong>;
    else if (m.type === "italic") out = <em key={key}>{out}</em>;
    else if (m.type === "strike") out = <s key={key}>{out}</s>;
    else if (m.type === "underline") out = <u key={key}>{out}</u>;
    else if (m.type === "code") out = <code key={key}>{out}</code>;
    else if (m.type === "highlight") out = <mark key={key}>{out}</mark>;
  }
  return out;
}

export function renderNodes(
  nodes: JSONNode[] | undefined,
  ctx: { h2: number } = { h2: 0 },
): ReactNode[] {
  return (nodes ?? []).map((n, i) => renderNode(n, i, ctx));
}

function renderNode(n: JSONNode, key: number, ctx: { h2: number }): ReactNode {
  const kids = () => renderNodes(n.content, ctx);
  switch (n.type) {
    case "text":
      return <span key={key}>{marks(n, n.text ?? "", key)}</span>;
    case "hardBreak":
      return <br key={key} />;
    case "citation": {
      const a = (n.attrs ?? {}) as { alias?: string; label?: string; abstractOnly?: boolean };
      return (
        <span key={key}>
          <a
            href={`#ref-${a.alias}`}
            className="cite-chip"
            data-abstract-only={String(Boolean(a.abstractOnly))}
            title={a.abstractOnly ? `${a.label} — abstract only` : a.label}
          >
            {a.label}
          </a>
          <wbr />
        </span>
      );
    }
    case "paragraph":
      return <p key={key}>{kids()}</p>;
    case "heading": {
      const level = Math.min(4, Math.max(2, Number(n.attrs?.level) || 2));
      if (level === 2) {
        const id = `section-${ctx.h2++}`;
        return (
          <h2 key={key} id={id}>
            {kids()}
          </h2>
        );
      }
      return level === 3 ? <h3 key={key}>{kids()}</h3> : <h4 key={key}>{kids()}</h4>;
    }
    case "bulletList":
      return <ul key={key}>{kids()}</ul>;
    case "orderedList":
      return (
        <ol key={key} start={Number(n.attrs?.start) || 1}>
          {kids()}
        </ol>
      );
    case "listItem":
      return <li key={key}>{kids()}</li>;
    case "blockquote":
      return <blockquote key={key}>{kids()}</blockquote>;
    case "horizontalRule":
      return <hr key={key} />;
    default:
      return n.content ? <div key={key}>{kids()}</div> : null;
  }
}

export function DocView({ doc, className }: { doc: JSONNode | null; className?: string }) {
  return <div className={className ?? "paper-prose"}>{renderNodes(doc?.content)}</div>;
}
