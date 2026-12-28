"use client";

import { useState } from "react";
import { FlaskConical, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { AdminPage, Section } from "./ui";
import { adminCall, useAdmin } from "./use-admin";

import { useAction } from "@/lib/browser/use-action";
import { confirmDialog } from "@/components/confirm-dialog";
type Row = {
  id: string;
  provider: string;
  model: string | null;
  tasks: string[] | null;
  priority: number;
  enabled: boolean;
  is_paid: boolean;
  rpm: number | null;
  rpd: number | null;
  tpm: number | null;
  cost_in_per_m: number | null;
  cost_out_per_m: number | null;
  tiers: string[] | null;
  envModels: string[];
  today: { ok: number; failed: number };
};
const TASKS = ["plan", "note", "outline", "section", "quiz", "grade", "podcast", "tags"];
const TIERS = ["free_only", "paid_first"];

function NumField({ label, value, onSave }: { label: string; value: number | null; onSave: (v: number | null) => void }) {
  const initial = value === null ? "" : String(value);
  const [v, setV] = useState(initial);
  return (
    <label className="space-y-0.5">
      <span className="meta block">{label}</span>
      <Input
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => {
          if (v !== initial && (v === "" || Number.isFinite(Number(v)))) onSave(v === "" ? null : Number(v));
        }}
        inputMode="decimal"
        className="h-7 w-24 font-mono text-xs"
      />
    </label>
  );
}

function ProviderCard({ r, onChange }: { r: Row; onChange: () => void }) {
  const [model, setModel] = useState(r.model ?? "");
  const [testing, setTesting] = useState(false);
  const tasks = r.tasks ?? [];
  const tiers = r.tiers ?? [];
  const save = async (body: Record<string, unknown>) => {
    if (await adminCall(`/api/admin/providers/${r.id}`, "PATCH", body, "Saved")) onChange();
  };
  async function test() {
    setTesting(true);
    const res = await adminCall<{ ok: boolean; reply?: string; model?: string; error?: string; ms: number }>(`/api/admin/providers/${r.id}/test`, "POST", {});
    setTesting(false);
    if (res?.ok) toast.success(`${res.model}: "${res.reply}" (${res.ms} ms)`);
    else if (res) toast.error(`Test failed: ${res.error}`);
  }
  async function remove() {
    if (!(await confirmDialog({ title: `Delete the ${r.provider} row?`, body: "The router stops using it straight away.", destructive: true }))) return;
    if (await adminCall(`/api/admin/providers/${r.id}`, "DELETE", undefined, "Deleted")) onChange();
  }
  return (
    <div className={`space-y-3 rounded-lg border p-4 ${r.enabled ? "" : "opacity-70"}`}>
      <div className="flex flex-wrap items-center gap-3">
        <Switch checked={r.enabled} onCheckedChange={(v) => save({ enabled: Boolean(v) })} aria-label={`Enable ${r.provider}`} />
        <span className="font-mono">{r.provider}</span>
        {r.is_paid && <span className="rounded-sm border border-warn/50 px-1 font-mono text-[10px] text-warn uppercase">paid</span>}
        <span className="meta">
          today {r.today.ok} ok · {r.today.failed} failed
        </span>
        <div className="ml-auto flex gap-1">
          <Button size="xs" variant="outline" onClick={test} disabled={testing}>
            <FlaskConical /> {testing ? "testing…" : "Test call"}
          </Button>
          <Button size="icon-xs" variant="ghost" aria-label="Delete provider row" onClick={remove}>
            <Trash2 />
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-64 flex-1 space-y-0.5">
          <span className="meta block">model id (empty = from env: {r.envModels.join(", ") || "not set"})</span>
          <Input value={model} onChange={(e) => setModel(e.target.value)} onBlur={() => model !== (r.model ?? "") && save({ model: model.trim() || null })} className="h-7 font-mono text-xs" />
        </label>
        <NumField label="priority" value={r.priority} onSave={(v) => save({ priority: v ?? 100 })} />
        <NumField label="req/min" value={r.rpm} onSave={(v) => save({ rpm: v })} />
        <NumField label="req/day" value={r.rpd} onSave={(v) => save({ rpd: v })} />
        <NumField label="tokens/min" value={r.tpm} onSave={(v) => save({ tpm: v })} />
        <NumField label="$ in / M tok" value={r.cost_in_per_m === null ? null : Number(r.cost_in_per_m)} onSave={(v) => save({ cost_in_per_m: v ?? 0 })} />
        <NumField label="$ out / M tok" value={r.cost_out_per_m === null ? null : Number(r.cost_out_per_m)} onSave={(v) => save({ cost_out_per_m: v ?? 0 })} />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
        <span className="meta">tasks (none ticked = all):</span>
        {TASKS.map((t) => (
          <label key={t} className="flex items-center gap-1">
            <input type="checkbox" checked={tasks.includes(t)} onChange={(e) => save({ tasks: e.target.checked ? [...tasks, t] : tasks.filter((x) => x !== t) })} />
            {t}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
        <span className="meta">serves AI tiers:</span>
        {TIERS.map((t) => (
          <label key={t} className="flex items-center gap-1">
            <input type="checkbox" checked={tiers.includes(t)} onChange={(e) => save({ tiers: e.target.checked ? [...tiers, t] : tiers.filter((x) => x !== t) })} />
            {t}
          </label>
        ))}
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={r.is_paid} onChange={(e) => save({ is_paid: e.target.checked })} /> paid model (never used for free_only plans)
        </label>
      </div>
    </div>
  );
}

export function Providers() {
  const { data, error, reload } = useAdmin<{ providers: Row[] }>("/api/admin/providers");
  const [name, setName] = useState("");
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (await adminCall("/api/admin/providers", "POST", { provider: name.trim().toLowerCase(), enabled: false }, "Added (disabled)")) {
      setName("");
      reload();
    }
  }
  const addAction = useAction(add);
  return (
    <AdminPage title="AI providers and models" kicker="router">
      <p className="max-w-3xl text-sm text-muted-foreground">
        Lower priority is tried first; on a 429 or 5xx the router falls back to the next row. A row with no model uses the provider&apos;s env var. A paid provider also needs its adapter and API key; free plans never reach it.
      </p>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!data && !error && <p className="meta">loading…</p>}
      <div className="space-y-3">
        {data?.providers.map((r) => (
          <ProviderCard key={r.id + JSON.stringify(r)} r={r} onChange={reload} />
        ))}
      </div>
      <Section title="add a provider row">
        <form className="flex max-w-md gap-2" onSubmit={addAction.onSubmit}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="groq, gemini, openrouter…" className="font-mono" aria-label="Provider name" />
          <Button type="submit" pending={addAction.pending} disabled={name.trim().length < 2}>
            <Plus /> Add
          </Button>
        </form>
      </Section>
    </AdminPage>
  );
}
