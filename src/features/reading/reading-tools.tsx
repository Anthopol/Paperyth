"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { AlignJustify, AlignLeft, ListTree, Type } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Reading aids shared by the owner's synthesis page and the public page:
 * text size and alignment (saved on this device), a reading-progress bar and a
 * table of contents that follows the section you're reading.
 */

type Align = "auto" | "justify" | "left";
type Size = "s" | "m" | "l";
const KEY = "paperyth:reading";

type Prefs = { align: Align; size: Size };
const DEFAULT_PREFS: Prefs = { align: "auto", size: "m" };

function readPrefs(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>;
    return { align: v.align ?? "auto", size: v.size ?? "m" };
  } catch {
    return DEFAULT_PREFS;
  }
}
function applyPrefs(p: Prefs) {
  const el = document.documentElement;
  el.dataset.readAlign = p.align;
  el.dataset.readSize = p.size;
}

// A tiny store over localStorage, shared by every ReadingOptions on the page.
let cached: Prefs | null = null;
const prefListeners = new Set<() => void>();
const prefStore = {
  subscribe: (l: () => void) => (prefListeners.add(l), () => prefListeners.delete(l)),
  get: () => (cached ??= readPrefs()),
  server: () => DEFAULT_PREFS,
  set(next: Prefs) {
    cached = next;
    localStorage.setItem(KEY, JSON.stringify(next));
    prefListeners.forEach((l) => l());
  },
};

/** "Aa" menu: text size and justified / left-aligned text. Auto = justified on wider screens, left on phones. */
export function ReadingOptions({ className }: { className?: string }) {
  const prefs = useSyncExternalStore(prefStore.subscribe, prefStore.get, prefStore.server);
  useEffect(() => applyPrefs(prefs), [prefs]);
  const update = (p: Partial<Prefs>) => prefStore.set({ ...prefs, ...p });
  const opt = (active: boolean) =>
    cn(
      "flex-1 rounded px-2 py-1.5 text-xs",
      active ? "bg-foreground text-background" : "hover:bg-muted",
    );
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button size="sm" variant="ghost" className={className} aria-label="Reading options" />
        }
      >
        <Type /> Aa
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-3 p-3">
        <div className="space-y-1.5">
          <p className="kicker">Text size</p>
          <div className="flex gap-1 rounded-md border p-0.5">
            {(["s", "m", "l"] as Size[]).map((s) => (
              <button
                key={s}
                type="button"
                className={opt(prefs.size === s)}
                onClick={() => update({ size: s })}
                aria-pressed={prefs.size === s}
              >
                <span style={{ fontSize: s === "s" ? 12 : s === "m" ? 14 : 16 }}>
                  {s === "s" ? "Small" : s === "m" ? "Medium" : "Large"}
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <p className="kicker">Alignment</p>
          <div className="flex gap-1 rounded-md border p-0.5">
            {(
              [
                ["auto", "Auto", null],
                ["justify", "Justified", AlignJustify],
                ["left", "Left", AlignLeft],
              ] as const
            ).map(([a, label, Icon]) => (
              <button
                key={a}
                type="button"
                className={cn(
                  opt(prefs.align === a),
                  "inline-flex items-center justify-center gap-1",
                )}
                onClick={() => update({ align: a })}
                aria-pressed={prefs.align === a}
              >
                {Icon && <Icon className="size-3.5" />} {label}
              </button>
            ))}
          </div>
          <p className="meta">
            Auto: justified on wider screens, left-aligned on phones (narrow justified lines leave
            gaps).
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Thin bar at the very top showing how far through the article you are. */
export function ReadingProgress({ targetId }: { targetId: string }) {
  const [pct, setPct] = useState(0);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = document.getElementById(targetId);
      if (!el) return;
      const r = el.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      setPct(total <= 0 ? 100 : Math.min(100, Math.max(0, (-r.top / total) * 100)));
    };
    const on = () => (raf ||= requestAnimationFrame(update));
    update();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [targetId]);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5" aria-hidden>
      <div
        className="bg-cite h-full transition-[width] duration-150"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

type Heading = { el: HTMLElement; text: string };

function subscribeHeadings(root: string, cb: () => void) {
  const el = document.getElementById(root);
  if (!el) return () => undefined;
  const mo = new MutationObserver(cb);
  mo.observe(el, { childList: true, subtree: true, characterData: true });
  return () => mo.disconnect();
}

/** The article's section headings (h2), read from the page so it works for the editor and the static page alike. */
function useHeadings(rootId: string): Heading[] {
  const [list, setList] = useState<Heading[]>([]);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const read = () => {
      const root = document.getElementById(rootId);
      const hs = root ? [...root.querySelectorAll<HTMLElement>(".paper-prose h2")] : [];
      setList((prev) => {
        const next = hs
          .map((el) => ({ el, text: el.textContent?.trim() ?? "" }))
          .filter((h) => h.text);
        return prev.length === next.length &&
          prev.every((p, i) => p.el === next[i].el && p.text === next[i].text)
          ? prev
          : next;
      });
    };
    read();
    const unsub = subscribeHeadings(rootId, () => {
      if (t) clearTimeout(t);
      t = setTimeout(read, 200);
    });
    return () => {
      unsub();
      if (t) clearTimeout(t);
    };
  }, [rootId]);
  return list;
}

function useActive(headings: Heading[]): number {
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (!headings.length) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const line = window.innerHeight * 0.25;
      let idx = 0;
      headings.forEach((h, i) => {
        if (h.el.getBoundingClientRect().top <= line) idx = i;
      });
      setActive(idx);
    };
    const on = () => (raf ||= requestAnimationFrame(update));
    update();
    window.addEventListener("scroll", on, { passive: true });
    return () => {
      window.removeEventListener("scroll", on);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [headings]);
  return active;
}

const noopSub = () => () => undefined;

/** Table of contents. `variant="rail"` for a sticky side column, `"collapsible"` for the top of the article on small screens. */
export function Contents({
  rootId,
  variant,
  className,
  onNavigate,
}: {
  rootId: string;
  variant: "rail" | "collapsible";
  className?: string;
  onNavigate?: () => void;
}) {
  const headings = useHeadings(rootId);
  const active = useActive(headings);
  const mounted = useSyncExternalStore(
    noopSub,
    () => true,
    () => false,
  );
  if (!mounted || headings.length < 2) return null;
  const go = (h: Heading) => {
    h.el.scrollIntoView({ behavior: "smooth", block: "start" });
    onNavigate?.();
  };
  const list = (
    <ol className="space-y-0.5">
      {headings.map((h, i) => (
        <li key={i}>
          <button
            type="button"
            onClick={() => go(h)}
            aria-current={i === active ? "location" : undefined}
            className={cn(
              "block w-full border-l-2 py-1 pr-1 pl-3 text-left font-serif text-[13.5px] leading-snug transition-colors",
              i === active
                ? "border-cite text-foreground"
                : "text-muted-foreground hover:border-border hover:text-foreground border-transparent",
            )}
          >
            {h.text}
          </button>
        </li>
      ))}
    </ol>
  );
  if (variant === "rail") {
    return (
      <nav aria-label="Contents" className={cn("space-y-2", className)}>
        <p className="kicker flex items-center gap-1.5">
          <ListTree className="size-3.5" /> Contents
        </p>
        {list}
      </nav>
    );
  }
  return (
    <details className={cn("group bg-card/60 rounded-md border", className)}>
      <summary className="kicker flex cursor-pointer list-none items-center gap-1.5 px-3 py-2.5">
        <ListTree className="size-3.5" /> Contents · {headings.length} sections
        <span className="ml-auto transition-transform group-open:rotate-90">›</span>
      </summary>
      <nav aria-label="Contents" className="border-t px-1 py-2">
        {list}
      </nav>
    </details>
  );
}
