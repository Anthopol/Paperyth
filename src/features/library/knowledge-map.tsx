"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, Network } from "lucide-react";
import { api } from "@/lib/browser/api";
import { NativeSelect } from "@/components/native-select";
import { Input } from "@/components/ui/input";
import { buttonVariants } from "@/components/ui/button";

// The graph library touches window: load it on the client only, on this page only.
const ForceGraph2D = dynamic(() => import("react-force-graph-2d"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center">
      <Loader2 className="text-muted-foreground size-5 animate-spin" />
    </div>
  ),
});

type GNode = {
  id: string;
  kind: "synthesis" | "paper" | "tag";
  label: string;
  href: string;
  year?: number | null;
  size: number;
  x?: number;
  y?: number;
};
type GEdge = {
  source: string | GNode;
  target: string | GNode;
  kind: "uses" | "cites" | "similar" | "tagged";
  weight: number;
};
type Graph = { nodes: GNode[]; edges: GEdge[]; truncated: boolean };

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

function useColors() {
  const [c, setC] = useState({
    synthesis: "#b5532a",
    paper: "#4a6fa5",
    tag: "#7a7a7a",
    edge: "rgba(120,120,120,0.35)",
    text: "#222",
    bg: "#fff",
  });
  useEffect(() => {
    const read = () => {
      const s = getComputedStyle(document.documentElement);
      const v = (n: string, f: string) => s.getPropertyValue(n).trim() || f;
      setC({
        synthesis: v("--cite", "#b5532a"),
        paper: v("--chart-2", "#4a6fa5"),
        tag: v("--muted-foreground", "#7a7a7a"),
        edge: v("--border", "rgba(120,120,120,0.35)"),
        text: v("--foreground", "#222"),
        bg: v("--background", "#fff"),
      });
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return c;
}

export function KnowledgeMap() {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [data, setData] = useState<Graph | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tag, setTag] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showPapers, setShowPapers] = useState(true);
  const [showTags, setShowTags] = useState(true);
  const [tags, setTags] = useState<string[]>([]);
  const colors = useColors();

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setSize({ w: Math.floor(e.contentRect.width), h: Math.floor(e.contentRect.height) }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let live = true;
    const sp = new URLSearchParams();
    if (tag) sp.set("tag", tag);
    if (/^\d{4}$/.test(from)) sp.set("from", from);
    if (/^\d{4}$/.test(to)) sp.set("to", to);
    api<Graph>(`/api/graph?${sp}`)
      .then((g) => {
        if (!live) return;
        setData(g);
        if (!tag)
          setTags(
            g.nodes
              .filter((n) => n.kind === "tag")
              .map((n) => n.label.slice(1))
              .sort(),
          );
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [tag, from, to]);

  const graph = useMemo(() => {
    if (!data) return { nodes: [], links: [] };
    const nodes = data.nodes
      .filter((n) => (n.kind !== "paper" || showPapers) && (n.kind !== "tag" || showTags))
      .map((n) => ({ ...n }));
    const ids = new Set(nodes.map((n) => n.id));
    const links = data.edges
      .filter((e) => ids.has(String(e.source)) && ids.has(String(e.target)))
      .map((e) => ({ ...e }));
    return { nodes, links };
  }, [data, showPapers, showTags]);

  const counts = data
    ? {
        s: data.nodes.filter((n) => n.kind === "synthesis").length,
        p: data.nodes.filter((n) => n.kind === "paper").length,
      }
    : null;

  return (
    <div className="flex h-[calc(100dvh-8rem)] flex-col md:h-[calc(100dvh-3rem)]">
      <div className="flex flex-wrap items-end gap-3 border-b px-4 py-3 md:px-6">
        <div className="mr-auto">
          <p className="kicker">knowledge map</p>
          <p className="meta">
            {counts
              ? `${counts.s} syntheses · ${counts.p} papers${data?.truncated ? " (first 400 papers)" : ""}`
              : "loading…"}
          </p>
        </div>
        <label className="space-y-0.5">
          <span className="meta block">tag</span>
          <NativeSelect
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            className="h-7 w-40 text-xs"
            aria-label="Filter by tag"
          >
            <option value="">all</option>
            {tags.map((t) => (
              <option key={t} value={t}>
                #{t}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="space-y-0.5">
          <span className="meta block">from</span>
          <Input
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            placeholder="2024"
            inputMode="numeric"
            className="h-7 w-20 text-xs"
            aria-label="Created from year"
          />
        </label>
        <label className="space-y-0.5">
          <span className="meta block">to</span>
          <Input
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="2026"
            inputMode="numeric"
            className="h-7 w-20 text-xs"
            aria-label="Created to year"
          />
        </label>
        <label className="meta flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={showPapers}
            onChange={(e) => setShowPapers(e.target.checked)}
          />{" "}
          papers
        </label>
        <label className="meta flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={showTags}
            onChange={(e) => setShowTags(e.target.checked)}
          />{" "}
          tags
        </label>
      </div>

      <div ref={box} className="grid-paper relative min-h-0 flex-1 overflow-hidden">
        {error && <p className="text-destructive p-6 text-sm">{error}</p>}
        {data && !data.nodes.length && (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <Network className="text-muted-foreground size-8" />
            <p className="font-serif text-lg">Your map grows with every research.</p>
            <Link href="/research/new" className={buttonVariants({ size: "sm" })}>
              Start one
            </Link>
          </div>
        )}
        {data && data.nodes.length > 0 && (
          <ForceGraph2D
            width={size.w}
            height={size.h}
            graphData={graph}
            backgroundColor="rgba(0,0,0,0)"
            nodeId="id"
            nodeVal={(n) => (n as GNode).size}
            nodeLabel={(n) => esc((n as GNode).label)}
            linkColor={(l) =>
              (l as GEdge).kind === "similar"
                ? colors.paper
                : (l as GEdge).kind === "cites"
                  ? colors.synthesis
                  : colors.edge
            }
            linkLineDash={(l) => ((l as GEdge).kind === "similar" ? [2, 2] : null)}
            linkWidth={(l) => ((l as GEdge).kind === "cites" ? 1.2 : 0.6)}
            cooldownTicks={150}
            onNodeClick={(n) => router.push((n as GNode).href)}
            nodeCanvasObject={(obj, ctx, scale) => {
              const n = obj as GNode;
              const r = Math.sqrt(n.size) * 2.2;
              ctx.beginPath();
              ctx.arc(n.x ?? 0, n.y ?? 0, r, 0, 2 * Math.PI);
              ctx.fillStyle =
                n.kind === "synthesis"
                  ? colors.synthesis
                  : n.kind === "paper"
                    ? colors.paper
                    : colors.tag;
              ctx.globalAlpha = n.kind === "tag" ? 0.7 : 1;
              ctx.fill();
              ctx.globalAlpha = 1;
              if (n.kind === "synthesis" || n.kind === "tag" || scale > 2.2) {
                const fs = Math.max(10 / scale, n.kind === "synthesis" ? 4 : 3);
                ctx.font = `${n.kind === "synthesis" ? "600 " : ""}${fs}px ui-sans-serif, system-ui`;
                ctx.fillStyle = colors.text;
                ctx.textAlign = "center";
                ctx.textBaseline = "top";
                const label = n.label.length > 40 ? `${n.label.slice(0, 38)}…` : n.label;
                ctx.fillText(label, n.x ?? 0, (n.y ?? 0) + r + 1);
              }
            }}
            nodePointerAreaPaint={(obj, color, ctx) => {
              const n = obj as GNode;
              ctx.fillStyle = color;
              ctx.beginPath();
              ctx.arc(n.x ?? 0, n.y ?? 0, Math.sqrt(n.size) * 2.2 + 2, 0, 2 * Math.PI);
              ctx.fill();
            }}
          />
        )}
        <div className="bg-background/90 pointer-events-none absolute bottom-3 left-3 space-y-1 rounded-md border px-3 py-2 text-xs">
          <p className="flex items-center gap-2">
            <span
              className="inline-block size-2.5 rounded-full"
              style={{ background: colors.synthesis }}
            />{" "}
            synthesis
          </p>
          <p className="flex items-center gap-2">
            <span
              className="inline-block size-2.5 rounded-full"
              style={{ background: colors.paper }}
            />{" "}
            paper
          </p>
          <p className="flex items-center gap-2">
            <span
              className="inline-block size-2.5 rounded-full"
              style={{ background: colors.tag }}
            />{" "}
            tag
          </p>
          <div className="mt-1.5 space-y-1 border-t pt-1.5">
            <p
              className="flex items-center gap-2"
              title="A research project draws on this paper, or carries this tag"
            >
              <span className="inline-block w-5 border-t" style={{ borderColor: colors.edge }} />{" "}
              uses / tagged
            </p>
            <p
              className="flex items-center gap-2"
              title="One paper cites the other (from its reference list)"
            >
              <span
                className="inline-block w-5 border-t-2"
                style={{ borderColor: colors.synthesis }}
              />{" "}
              cites
            </p>
            <p
              className="flex items-center gap-2"
              title="The two papers are about closely related things (by meaning, not by citation)"
            >
              <span
                className="inline-block w-5 border-t-2 border-dotted"
                style={{ borderColor: colors.paper }}
              />{" "}
              similar topic
            </p>
          </div>
          <p className="meta">tap a node to open it</p>
        </div>
      </div>
    </div>
  );
}
