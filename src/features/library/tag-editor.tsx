"use client";

import { useState } from "react";
import { Tags, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/browser/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Edit a research's tags (auto-suggested from the plan, editable). */
export function TagEditor({ collectionId, tags, suggestions, onSaved }: { collectionId: string; tags: string[]; suggestions: string[]; onSaved: (tags: string[]) => void }) {
  const [list, setList] = useState(tags);
  const [draft, setDraft] = useState("");
  const add = (t: string) => {
    const v = t.trim().toLowerCase().replace(/^#/, "").slice(0, 40);
    if (v && !list.includes(v) && list.length < 12) setList([...list, v]);
    setDraft("");
  };
  async function save() {
    try {
      await api(`/api/research/${collectionId}`, { method: "PATCH", body: { tags: list } });
      onSaved(list);
      toast.success("Tags saved");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <Popover onOpenChange={(o) => o && setList(tags)}>
      <PopoverTrigger render={<Button size="icon-xs" variant="ghost" aria-label="Edit tags" />}>
        <Tags />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-3">
        <p className="kicker">Tags</p>
        <div className="flex flex-wrap gap-1">
          {list.map((t) => (
            <span key={t} className="inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 font-mono text-[11px]">
              #{t}
              <button type="button" aria-label={`Remove ${t}`} onClick={() => setList(list.filter((x) => x !== t))}>
                <X className="size-3" />
              </button>
            </span>
          ))}
          {!list.length && <span className="meta">no tags</span>}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add(draft);
          }}
        >
          <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="add a tag, press Enter" className="h-7 text-sm" aria-label="New tag" />
        </form>
        {suggestions.filter((s) => !list.includes(s)).length > 0 && (
          <div className="flex flex-wrap gap-1">
            {suggestions
              .filter((s) => !list.includes(s))
              .slice(0, 8)
              .map((s) => (
                <button key={s} type="button" onClick={() => add(s)} className="rounded-sm border border-dashed px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground hover:text-foreground">
                  +{s}
                </button>
              ))}
          </div>
        )}
        <Button size="sm" className="w-full" onClick={save}>
          Save tags
        </Button>
      </PopoverContent>
    </Popover>
  );
}
