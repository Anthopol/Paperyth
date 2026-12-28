"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/native-select";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminPage, Section, Stat, Table, when } from "./ui";
import { adminCall, useAdmin } from "./use-admin";

import { confirmDialog } from "@/components/confirm-dialog";
type Ent = Record<string, number | boolean | string>;
type D = {
  profile: { id: string; email: string | null; display_name: string | null; username: string | null; role: string; suspended: boolean; created_at: string };
  plan: { plan_id: string; status: string; overrides: Ent; current_period_end: string | null } | null;
  entitlements: Ent;
  usage: { key: string; period: string; used: number }[];
  syntheses: number;
  plans: { id: string; name: string }[];
};

const KEYS: { key: string; type: "number" | "boolean" | "length" | "tier"; label: string }[] = [
  { key: "syntheses_per_day", type: "number", label: "syntheses / day" },
  { key: "syntheses_per_month", type: "number", label: "syntheses / month" },
  { key: "max_length", type: "length", label: "max length" },
  { key: "quiz_generations_per_day", type: "number", label: "quizzes / day" },
  { key: "uploads_per_month", type: "number", label: "uploads / month" },
  { key: "cloud_audio_mb", type: "number", label: "cloud audio MB" },
  { key: "ai_requests_per_day", type: "number", label: "AI requests / day" },
  { key: "podcast_mode", type: "boolean", label: "podcast mode" },
  { key: "public_pages", type: "boolean", label: "public pages" },
  { key: "ai_tier", type: "tier", label: "AI tier" },
];

/** Edits entitlement overrides: empty = use the plan's value. -1 = unlimited. */
export function EntitlementsForm({ value, placeholder, onSave, saveLabel = "Save" }: { value: Ent; placeholder?: Ent; onSave: (v: Ent) => void; saveLabel?: string }) {
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(value).map(([k, v]) => [k, String(v)])));
  function build(): Ent {
    const out: Ent = {};
    for (const { key, type } of KEYS) {
      const v = draft[key];
      if (v === undefined || v === "") continue;
      out[key] = type === "number" ? Number(v) : type === "boolean" ? v === "true" : v;
    }
    return out;
  }
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {KEYS.map(({ key, type, label }) => (
          <label key={key} className="space-y-1">
            <span className="meta block">{label}</span>
            {type === "number" ? (
              <Input type="number" min={-1} value={draft[key] ?? ""} placeholder={placeholder ? String(placeholder[key] ?? "") : ""} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} className="h-8 font-mono" />
            ) : (
              <NativeSelect value={draft[key] ?? ""} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}>
                <option value="">{placeholder ? `plan: ${String(placeholder[key])}` : "—"}</option>
                {(type === "boolean" ? ["true", "false"] : type === "length" ? ["short", "medium", "long"] : ["free_only", "paid_first"]).map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </NativeSelect>
            )}
          </label>
        ))}
      </div>
      <p className="meta">Leave empty to use the plan value. -1 means unlimited.</p>
      <Button size="sm" onClick={() => onSave(build())}>
        {saveLabel}
      </Button>
    </div>
  );
}

export function UserDetail({ uid }: { uid: string }) {
  const { data, error, reload } = useAdmin<D>(`/api/admin/users/${uid}`);
  const patch = async (body: Record<string, unknown>, msg: string) => {
    if (await adminCall(`/api/admin/users/${uid}`, "PATCH", body, msg)) reload();
  };
  if (error) return <AdminPage title="User">{<p className="text-sm text-destructive">{error}</p>}</AdminPage>;
  if (!data) return <AdminPage title="User">{<Skeleton className="h-40 w-full" />}</AdminPage>;
  const p = data.profile;
  return (
    <AdminPage title={p.display_name ?? p.email ?? "User"} kicker="admin · user">
      <p className="meta">
        {p.email} · {p.username ? `@${p.username} · ` : ""}joined {when(p.created_at)} · {data.syntheses} syntheses
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="plan" value={data.plan?.plan_id ?? "free"} sub={data.plan?.status} />
        <Stat label="role" value={p.role} />
        <Stat label="status" value={p.suspended ? "suspended" : "active"} tone={p.suspended ? "warn" : "ok"} />
      </div>
      <Section title="actions">
        <div className="flex flex-wrap items-end gap-2">
          <label className="space-y-1">
            <span className="meta block">plan</span>
            <NativeSelect value={data.plan?.plan_id ?? "free"} onChange={(e) => patch({ plan_id: e.target.value }, "Plan changed")} className="w-40">
              {data.plans.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {pl.name}
                </option>
              ))}
            </NativeSelect>
          </label>
          <Button size="sm" variant={p.suspended ? "outline" : "destructive"} onClick={async () => (await confirmDialog(p.suspended ? { title: "Unsuspend this user?", confirmLabel: "Unsuspend" } : { title: "Suspend this user?", body: "They'll be signed out of the app.", confirmLabel: "Suspend", destructive: true })) && patch({ suspended: !p.suspended }, p.suspended ? "Unsuspended" : "Suspended")}>
            {p.suspended ? "Unsuspend" : "Suspend"}
          </Button>
          <Button size="sm" variant="outline" onClick={async () => (await confirmDialog(p.role === "admin" ? { title: "Remove the admin role?", confirmLabel: "Remove admin", destructive: true } : { title: "Make this user an admin?", body: "They'll need two-factor sign-in to open the admin panel.", confirmLabel: "Make admin" })) && patch({ role: p.role === "admin" ? "user" : "admin" }, "Role changed")}>
            {p.role === "admin" ? "Remove admin" : "Make admin"}
          </Button>
        </div>
      </Section>
      <Section title="custom limits (override the plan)">
        <EntitlementsForm key={JSON.stringify(data.plan?.overrides ?? {})} value={data.plan?.overrides ?? {}} placeholder={data.entitlements} onSave={(v) => patch({ overrides: v }, "Limits saved")} />
      </Section>
      <Section title="usage this period">
        <Table head={["counter", "period", "used", "limit"]} empty={!data.usage.length}>
          {data.usage.map((u) => (
            <tr key={`${u.key}-${u.period}`}>
              <td className="font-mono text-xs">{u.key}</td>
              <td className="meta">{u.period}</td>
              <td className="font-mono tabular-nums">{u.used}</td>
              <td className="font-mono tabular-nums">{String(data.entitlements[u.key] ?? "—")}</td>
            </tr>
          ))}
        </Table>
      </Section>
    </AdminPage>
  );
}
