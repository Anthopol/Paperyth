"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/browser/api";
import type { SearchPlan } from "@/lib/llm/prompts/plan";
import { Button } from "@/components/ui/button";

const AUTO_SECONDS = 10;

function ChipList({ label, items, onChange, mono }: { label: string; items: string[]; onChange: (v: string[]) => void; mono?: boolean }) {
  const [draft, setDraft] = useState("");
  return (
    <div>
      <p className="kicker mb-1.5">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {items.map((it, i) => (
          <span key={`${it}-${i}`} className={`inline-flex items-center gap-1 rounded border bg-card px-2 py-0.5 text-sm ${mono ? "font-mono text-xs" : ""}`}>
            {it}
            <button type="button" aria-label={`Remove ${it}`} onClick={() => onChange(items.filter((_, j) => j !== i))} className="text-muted-foreground hover:text-foreground">
              <X className="size-3" />
            </button>
          </span>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim()) onChange([...items, draft.trim()]);
            setDraft("");
          }}
          className="inline-flex items-center"
        >
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="add…" aria-label={`Add to ${label}`} className="w-28 rounded border border-dashed bg-transparent px-2 py-0.5 font-mono text-xs outline-none focus:border-ring" />
          <button type="submit" aria-label="Add" className="ml-1 text-muted-foreground hover:text-foreground">
            <Plus className="size-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}

/**
 * Shows the AI's search plan as editable chips. Untouched, it continues on its
 * own after a short countdown; any edit stops the countdown.
 */
export function PlanEditor({ id, plan, onContinue, disabled }: { id: string; plan: SearchPlan; onContinue: () => void; disabled?: boolean }) {
  const [draft, setDraft] = useState(plan);
  const [touched, setTouched] = useState(false);
  const [left, setLeft] = useState(AUTO_SECONDS);
  const fired = useRef(false);

  useEffect(() => {
    if (touched || disabled) return;
    const t = setInterval(() => setLeft((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [touched, disabled]);

  useEffect(() => {
    if (left <= 0 && !touched && !fired.current && !disabled) {
      fired.current = true;
      onContinue();
    }
  }, [left, touched, disabled, onContinue]);

  const edit = (patch: Partial<SearchPlan>) => {
    setTouched(true);
    setDraft((d) => ({ ...d, ...patch }));
  };

  async function run() {
    if (!draft.queries.length) return toast.error("Add at least one search query");
    if (touched) {
      try {
        await api(`/api/research/${id}/plan`, { body: { plan: draft } });
      } catch (e) {
        return toast.error((e as Error).message);
      }
    }
    fired.current = true;
    onContinue();
  }

  return (
    <section className="space-y-4 rounded-lg border bg-card p-4" aria-label="Search plan">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="kicker">search plan</p>
          {draft.notes && <p className="mt-1 font-serif text-sm text-muted-foreground italic">{draft.notes}</p>}
        </div>
        {!touched && !disabled && <span className="meta whitespace-nowrap">auto-continue in {Math.max(0, left)}s</span>}
      </div>
      <ChipList label="concepts" items={draft.concepts} onChange={(v) => edit({ concepts: v })} />
      <ChipList label="academic terms" items={draft.academic_terms} onChange={(v) => edit({ academic_terms: v })} />
      <ChipList label="queries" mono items={draft.queries} onChange={(v) => edit({ queries: v.slice(0, 6) })} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={draft.include_foundational} onChange={(e) => edit({ include_foundational: e.target.checked })} />
        Include older, foundational work
      </label>
      <Button onClick={run} disabled={disabled}>
        <Search /> Search now
      </Button>
    </section>
  );
}
