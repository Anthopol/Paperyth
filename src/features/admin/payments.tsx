"use client";

import { Switch } from "@/components/ui/switch";
import { AdminPage, Section, Stat, Table, when } from "./ui";
import { adminCall, useAdmin } from "./use-admin";

import { confirmDialog } from "@/components/confirm-dialog";
type D = {
  enabled: boolean;
  gateways: string[];
  graceDays: number;
  subscriptions: { id: string; user_id: string; gateway: string; status: string; current_period_end: string | null; cancel_at_period_end: boolean; past_due_since: string | null; created_at: string }[];
  events: { id: string; gateway: string; event_id: string; type: string; status: string; error: string | null; created_at: string }[];
  payments: { id: string; reference: string; gateway: string; amount_minor: number | null; currency: string | null; status: string; created_at: string }[];
};

export function Payments() {
  const { data, error, reload } = useAdmin<D>("/api/admin/payments");
  async function toggle(v: boolean) {
    const ok = await confirmDialog(
      v
        ? { title: "Turn payments on?", body: "Users will see pricing and can pay with live keys.", confirmLabel: "Turn on" }
        : { title: "Turn payments off?", body: "Pricing and checkout disappear; existing subscriptions keep running.", confirmLabel: "Turn off", destructive: true },
    );
    if (!ok) return;
    if (await adminCall("/api/admin/settings", "PATCH", { key: "payments_enabled", value: v }, "Saved")) reload();
  }
  return (
    <AdminPage title="Payments" kicker="billing">
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!data && !error && <p className="meta">loading…</p>}
      {data && (
        <>
          <label className="flex max-w-xl items-center justify-between gap-3 rounded-md border p-3 text-sm">
            <span>
              Payments master switch
              <span className="meta block">Off: pricing and upgrade screens are hidden and billing routes return 404. Set the gateway keys before turning it on.</span>
            </span>
            <Switch checked={data.enabled} onCheckedChange={(v) => toggle(Boolean(v))} />
          </label>
          <p className="meta">
            paystack webhook URL: <code className="select-all">{typeof window === "undefined" ? "" : window.location.origin}/api/billing/webhook/paystack</code>
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="active gateways" value={data.gateways.join(", ") || "none"} />
            <Stat label="grace period" value={`${data.graceDays} days`} sub="past_due → Free after this" />
            <Stat label="subscriptions" value={data.subscriptions.length} sub={`${data.subscriptions.filter((s) => s.status === "active").length} active`} />
          </div>
          <Section title="subscriptions">
            <Table head={["user", "gateway", "status", "period end", "created"]} empty={!data.subscriptions.length}>
              {data.subscriptions.map((s) => (
                <tr key={s.id}>
                  <td className="font-mono text-xs">{s.user_id.slice(0, 8)}</td>
                  <td className="font-mono text-xs">{s.gateway}</td>
                  <td className="text-xs">
                    {s.status}
                    {s.cancel_at_period_end ? " · cancels at period end" : ""}
                    {s.past_due_since ? ` · since ${when(s.past_due_since)}` : ""}
                  </td>
                  <td className="meta">{when(s.current_period_end)}</td>
                  <td className="meta">{when(s.created_at)}</td>
                </tr>
              ))}
            </Table>
          </Section>
          <Section title="payments">
            <Table head={["reference", "gateway", "amount", "status", "when"]} empty={!data.payments.length}>
              {data.payments.map((p) => (
                <tr key={p.id}>
                  <td className="font-mono text-xs">{p.reference}</td>
                  <td className="font-mono text-xs">{p.gateway}</td>
                  <td className="font-mono">{p.amount_minor !== null ? `${(p.amount_minor / 100).toLocaleString()} ${p.currency ?? ""}` : "—"}</td>
                  <td className="text-xs">{p.status}</td>
                  <td className="meta">{when(p.created_at)}</td>
                </tr>
              ))}
            </Table>
          </Section>
          <Section title="webhook events">
            <Table head={["type", "event id", "status", "error", "received"]} empty={!data.events.length}>
              {data.events.map((e) => (
                <tr key={e.id}>
                  <td className="font-mono text-xs">{e.type}</td>
                  <td className="max-w-48 truncate font-mono text-xs">{e.event_id}</td>
                  <td className="text-xs">{e.status}</td>
                  <td className="text-xs text-destructive">{e.error}</td>
                  <td className="meta">{when(e.created_at)}</td>
                </tr>
              ))}
            </Table>
          </Section>
        </>
      )}
    </AdminPage>
  );
}
