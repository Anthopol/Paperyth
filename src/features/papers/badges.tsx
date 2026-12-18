import { cn } from "@/lib/utils";

const STYLES = {
  fulltext: "border-ok/40 text-ok",
  abstract: "border-warn/50 text-warn",
  cornerstone: "border-cite/50 text-cite",
  uploaded: "border-chart-2/50 text-chart-2",
  foundational: "border-chart-4/50 text-chart-4",
} as const;

const LABELS = { fulltext: "Full text", abstract: "Abstract only", cornerstone: "Cornerstone", uploaded: "Uploaded", foundational: "Foundational" };

export function SourceBadge({ kind, className }: { kind: keyof typeof STYLES; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-[3px] border px-1.5 py-px font-mono text-[10px] tracking-wide uppercase", STYLES[kind], className)}>
      {LABELS[kind]}
    </span>
  );
}

export function authorLine(authors: { name: string }[] | null | undefined, max = 3) {
  const list = (authors ?? []).map((a) => a.name).filter(Boolean);
  if (!list.length) return "Unknown author";
  return list.length > max ? `${list.slice(0, max).join(", ")} et al.` : list.join(", ");
}
