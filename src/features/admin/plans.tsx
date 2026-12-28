"use client";

import { toast } from "sonner";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/native-select";
import { Switch } from "@/components/ui/switch";
import { AdminPage, Section, Table } from "./ui";
import { adminCall, useAdmin } from "./use-admin";
import { EntitlementsForm } from "./user-detail";

import { useAction } from "@/lib/browser/use-action";
import { confirmDialog } from "@/components/confirm-dialog";
type Price = { id: string; gateway: string; currency: string; interval: string; amount_minor: number; gateway_plan_code: string | null; active: boolean };
type Ent = Parameters<typeof EntitlementsForm>[0]["value"];
type Plan = { id: string; name: string; description: string | null; entitlements: Ent; is_public: boolean; sort: number; active: boolean; users: number; prices: Price[] };

function PriceRow({ p, onChange }: { p: Price; onChange: () => void }) {
  const [code, setCode] = useState(p.gateway_plan_code ?? "");
  const patch = async (body: Record<string, unknown>) => {
    if (await adminCall(`/api/admin/prices/${p.id}`, "PATCH", body, "Saved")) onChange();
  };
  return (
    <tr>
      <td className="font-mono text-xs">{p.gateway}</td>
      <td className="font-mono">
        {(p.amount_minor / 100).toLocaleString()} {p.currency}
      </td>
      <td className="text-xs">{p.interval}</td>
      <td>
        <Input value={code} onChange={(e) => setCode(e.target.value)} onBlur={() => code !== (p.gateway_plan_code ?? "") && patch({ gateway_plan_code: code.trim() || null })} className="h-7 font-mono text-xs" placeholder="PLN_…" aria-label="Gateway plan code" />
      </td>
      <td>
        <Switch checked={p.active} onCheckedChange={(v) => patch({ active: Boolean(v) })} aria-label="Price active" />
      </td>
      <td>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="Delete price"
          onClick={async () => {
            if (!(await confirmDialog({ title: "Delete this price?", body: "People already paying it keep their subscription; new checkouts can't use it.", destructive: true }))) return;
            if (await adminCall(`/api/admin/prices/${p.id}`, "DELETE", undefined, "Deleted")) onChange();
          }}
        >
          <Trash2 />
        </Button>
      </td>
    </tr>
  );
}

function PlanCard({ plan, onChange }: { plan: Plan; onChange: () => void }) {
  const [price, setPrice] = useState({ gateway: "paystack", currency: "NGN", interval: "month", amount: "" });
  const save = async (body: Record<string, unknown>) => {
    if (await adminCall(`/api/admin/plans/${plan.id}`, "PATCH", body, "Saved")) onChange();
  };
  async function addPrice(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(price.amount);
    if (!Number.isFinite(amount) || amount <= 0) return void toast.error("Enter an amount greater than 0");
    if (!/^[A-Z]{3}$/.test(price.currency)) return void toast.error("Currency is a 3-letter code, e.g. NGN");
    if (!/^[a-z0-9_-]{2,40}$/.test(price.gateway.trim())) return void toast.error("Gateway is a short id, e.g. paystack");
    const ok = await adminCall(`/api/admin/plans/${plan.id}/prices`, "POST", { gateway: price.gateway, currency: price.currency, interval: price.interval, amount_minor: Math.round(amount * 100) }, "Price added");
    if (ok) {
      setPrice({ ...price, amount: "" });
      onChange();
    }
  }
  const addPriceAction = useAction(addPrice);
  return (
    <div className="space-y-4 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-serif text-lg">{plan.name}</span>
        <span className="meta">
          id {plan.id} · {plan.users} users
        </span>
        <label className="meta ml-auto flex items-center gap-2">
          shown on pricing <Switch checked={plan.is_public} onCheckedChange={(v) => save({ is_public: Boolean(v) })} />
        </label>
        <label className="meta flex items-center gap-2">
          active <Switch checked={plan.active} disabled={plan.id === "free"} onCheckedChange={(v) => save({ active: Boolean(v) })} />
        </label>
      </div>
      <EntitlementsForm value={plan.entitlements} onSave={(v) => save({ entitlements: v })} saveLabel="Save entitlements" />
      <div className="space-y-2">
        <p className="kicker">prices</p>
        <Table head={["gateway", "amount", "interval", "gateway plan code", "active", ""]} empty={!plan.prices.length}>
          {plan.prices.map((p) => (
            <PriceRow key={p.id + JSON.stringify(p)} p={p} onChange={onChange} />
          ))}
        </Table>
        <form className="flex flex-wrap items-end gap-2" onSubmit={addPriceAction.onSubmit}>
          <Input value={price.gateway} onChange={(e) => setPrice({ ...price, gateway: e.target.value })} className="h-8 w-28 font-mono text-xs" aria-label="Gateway" />
          <Input value={price.currency} onChange={(e) => setPrice({ ...price, currency: e.target.value.toUpperCase().slice(0, 3) })} className="h-8 w-20 font-mono text-xs" aria-label="Currency" />
          <NativeSelect value={price.interval} onChange={(e) => setPrice({ ...price, interval: e.target.value })} className="w-28" aria-label="Interval">
            <option value="month">month</option>
            <option value="year">year</option>
          </NativeSelect>
          <Input value={price.amount} onChange={(e) => setPrice({ ...price, amount: e.target.value })} placeholder="amount, e.g. 5000" inputMode="decimal" className="h-8 w-36 font-mono text-xs" aria-label="Amount" />
          <Button size="sm" type="submit" pending={addPriceAction.pending} disabled={!price.amount}>
            <Plus /> Add price
          </Button>
        </form>
      </div>
    </div>
  );
}

export function Plans() {
  const { data, error, reload } = useAdmin<{ plans: Plan[] }>("/api/admin/plans");
  const [n, setN] = useState({ id: "", name: "" });
  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (await adminCall("/api/admin/plans", "POST", { id: n.id, name: n.name, entitlements: {}, is_public: false }, "Plan created (hidden)")) {
      setN({ id: "", name: "" });
      reload();
    }
  }
  const createAction = useAction(create);
  return (
    <AdminPage title="Plans and pricing" kicker="entitlements">
      <p className="max-w-3xl text-sm text-muted-foreground">Features and limits come from entitlements, never from plan names. Everyone starts on Free. Prices only matter once payments are switched on.</p>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!data && !error && <p className="meta">loading…</p>}
      <div className="space-y-4">
        {data?.plans.map((p) => (
          <PlanCard key={p.id + JSON.stringify(p)} plan={p} onChange={reload} />
        ))}
      </div>
      <Section title="new plan">
        <form className="flex flex-wrap gap-2" onSubmit={createAction.onSubmit}>
          <Input value={n.id} onChange={(e) => setN({ ...n, id: e.target.value.toLowerCase() })} placeholder="id (e.g. pro)" className="w-40 font-mono" aria-label="Plan id" />
          <Input value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} placeholder="name" className="w-48" aria-label="Plan name" />
          <Button type="submit" pending={createAction.pending} disabled={n.id.length < 2 || !n.name}>
            <Plus /> Create
          </Button>
        </form>
      </Section>
    </AdminPage>
  );
}
