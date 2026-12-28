"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Lock } from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import { api, ApiError } from "@/lib/browser/api";
import { canUpgrade } from "@/lib/browser/upgrade";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { MicButton } from "@/features/voice/mic-button";
import { BusyLabel } from "@/components/busy-label";
import { clampLength, lengthAllowedBy, NOT_ON_PLAN } from "@/lib/plan-access";

type Level = "beginner" | "professional";
type Length = "short" | "medium" | "long";

function Segmented<T extends string>({
  value,
  onChange,
  options,
  name,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; hint: string; locked?: boolean }[];
  name: string;
}) {
  return (
    <div role="radiogroup" aria-label={name} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          aria-disabled={o.locked || undefined}
          disabled={o.locked}
          title={o.locked ? NOT_ON_PLAN : undefined}
          onClick={() => !o.locked && onChange(o.value)}
          className={cn(
            "rounded-md border px-3 py-2 text-left transition-colors hover:bg-muted",
            value === o.value && "border-cite bg-cite/5 ring-1 ring-cite/40",
            o.locked && "cursor-not-allowed opacity-50 hover:bg-transparent",
          )}
        >
          <span className="flex items-center gap-1.5 text-sm font-medium">
            {o.label}
            {o.locked && <Lock className="size-3" aria-hidden />}
          </span>
          <span className="meta block leading-snug">{o.locked ? NOT_ON_PLAN.toLowerCase() : o.hint}</span>
        </button>
      ))}
    </div>
  );
}

export function NewResearchForm({ defaultLevel, defaultLength, maxLength }: { defaultLevel: Level; defaultLength: Length; maxLength: Length }) {
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [thesis, setThesis] = useState("");
  const [yearFrom, setYearFrom] = useState("");
  const [yearTo, setYearTo] = useState("");
  const [level, setLevel] = useState<Level>(defaultLevel);
  const [length, setLength] = useState<Length>(clampLength(defaultLength, maxLength));
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState<{ text: string; upgrade: boolean } | null>(null);

  const submitting = useRef(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setLimit(null);
    try {
      const { id } = await api<{ id: string }>("/api/research", {
        body: {
          topic,
          thesis: thesis || null,
          yearFrom: yearFrom ? Number(yearFrom) : null,
          yearTo: yearTo ? Number(yearTo) : null,
          level,
          length,
        },
      });
      router.push(`/research/${id}`);
    } catch (err) {
      submitting.current = false;
      setBusy(false);
      if (err instanceof ApiError && err.code === "limit_reached") {
        setLimit({ text: err.message, upgrade: canUpgrade(err) });
      } else toast.error(err instanceof Error ? err.message : "Couldn't start the research");
    }
  }

  return (
    <form onSubmit={submit} className="mt-8 space-y-7">
      <div className="space-y-1.5">
        <Label htmlFor="topic" className="kicker">
          topic or idea
        </Label>
        <div className="relative">
          <Textarea
            id="topic"
            required
            minLength={3}
            rows={4}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="e.g. how the Benin bronzes ended up in European museums"
            className="pr-12 font-serif text-lg leading-relaxed"
          />
          <div className="absolute right-2 bottom-2">
            <MicButton onText={(t) => setTopic((cur) => (cur ? `${cur.trimEnd()} ${t}` : t))} label="Speak your idea" />
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="thesis" className="kicker">
          my question or thesis <span className="normal-case">(optional)</span>
        </Label>
        <Textarea id="thesis" rows={2} value={thesis} onChange={(e) => setThesis(e.target.value)} placeholder="The angle the synthesis should answer" className="font-serif" />
      </div>

      <div className="space-y-1.5">
        <span className="kicker">date range (optional)</span>
        <div className="flex items-center gap-2">
          <Input aria-label="From year" inputMode="numeric" pattern="[0-9]{4}" placeholder="from 2016" value={yearFrom} onChange={(e) => setYearFrom(e.target.value.replace(/\D/g, "").slice(0, 4))} className="max-w-32 font-mono" />
          <span className="meta">—</span>
          <Input aria-label="To year" inputMode="numeric" pattern="[0-9]{4}" placeholder="to 2024" value={yearTo} onChange={(e) => setYearTo(e.target.value.replace(/\D/g, "").slice(0, 4))} className="max-w-32 font-mono" />
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="kicker">reading level</span>
        <Segmented
          name="Reading level"
          value={level}
          onChange={setLevel}
          options={[
            { value: "beginner", label: "Beginner", hint: "explains terms, keeps the depth" },
            { value: "professional", label: "Professional", hint: "field language" },
          ]}
        />
      </div>

      <div className="space-y-1.5">
        <span className="kicker">length</span>
        <Segmented
          name="Length"
          value={length}
          onChange={setLength}
          options={[
            { value: "long", label: "Long", hint: "deep review · 15–20 papers", locked: !lengthAllowedBy(maxLength, "long") },
            { value: "medium", label: "Medium", hint: "10–12 papers", locked: !lengthAllowedBy(maxLength, "medium") },
            { value: "short", label: "Short", hint: "6–8 papers" },
          ]}
        />
      </div>

      {limit && (
        <p role="alert" className="rounded-md border border-warn/40 bg-warn/10 p-3 text-sm">
          {limit.text}
          {limit.upgrade && (
            <>
              {" "}
              <Link href="/pricing" className="font-medium underline underline-offset-2">
                See plans
              </Link>
            </>
          )}
        </p>
      )}

      <Button
        type="submit"
        size="lg"
        pending={busy}
        disabled={topic.trim().length < 3}
        busyContent={<BusyLabel words={["Starting", "Reading your idea", "Opening your workspace"]} />}
      >
        Find papers <ArrowRight />
      </Button>
    </form>
  );
}
