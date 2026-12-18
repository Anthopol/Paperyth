"use client";

import { AdminPage, Section, Stat, Table } from "./ui";
import { useAdmin } from "./use-admin";
import { Skeleton } from "@/components/ui/skeleton";

type D = {
  users: { total: number; activeDay: number; activeWeek: number };
  syntheses: { total: number; day: number; week: number };
  ai: { providers: { provider: string; requests: number; failed: number; tokens: number; cost: number; rpd: number | null }[]; costToday: number };
  storage: { usedBytes: number; budgetBytes: number };
  revenue: { last30Days: Record<string, number> } | null;
};

const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;

export function Dashboard() {
  const { data, error } = useAdmin<D>("/api/admin/dashboard");
  return (
    <AdminPage title="Dashboard">
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!data && !error && <Skeleton className="h-40 w-full" />}
      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="users" value={data.users.total} sub={`${data.users.activeDay} active today · ${data.users.activeWeek} this week`} />
            <Stat label="syntheses" value={data.syntheses.total} sub={`${data.syntheses.day} started today · ${data.syntheses.week} this week`} />
            <Stat label="est. AI cost today" value={`$${data.ai.costToday.toFixed(4)}`} sub="free tiers cost $0" tone={data.ai.costToday > 0 ? "warn" : "ok"} />
            <Stat
              label="audio storage"
              value={mb(data.storage.usedBytes)}
              sub={`of ${mb(data.storage.budgetBytes)} free Supabase storage`}
              tone={data.storage.usedBytes > data.storage.budgetBytes * 0.8 ? "warn" : undefined}
            />
          </div>
          <Section title="AI usage today vs free limits">
            <Table head={["provider", "requests", "failed", "tokens", "daily limit", "used"]} empty={!data.ai.providers.length}>
              {data.ai.providers.map((p) => {
                const pct = p.rpd ? Math.round((p.requests / p.rpd) * 100) : null;
                return (
                  <tr key={p.provider}>
                    <td className="font-mono">{p.provider}</td>
                    <td className="font-mono tabular-nums">{p.requests}</td>
                    <td className="font-mono tabular-nums">{p.failed}</td>
                    <td className="font-mono tabular-nums">{p.tokens.toLocaleString()}</td>
                    <td className="font-mono tabular-nums">{p.rpd ?? "—"}</td>
                    <td>
                      {pct !== null ? (
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-24 overflow-hidden rounded bg-muted">
                            <div className={pct > 80 ? "h-full bg-destructive" : "h-full bg-cite"} style={{ width: `${Math.min(100, pct)}%` }} />
                          </div>
                          <span className="meta">{pct}%</span>
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </Table>
          </Section>
          {data.revenue && (
            <Section title="revenue · last 30 days">
              <div className="grid gap-3 sm:grid-cols-3">
                {Object.entries(data.revenue.last30Days).map(([cur, minor]) => (
                  <Stat key={cur} label={cur} value={(minor / 100).toLocaleString(undefined, { style: "currency", currency: cur })} />
                ))}
                {!Object.keys(data.revenue.last30Days).length && <p className="meta">No payments yet.</p>}
              </div>
            </Section>
          )}
        </>
      )}
    </AdminPage>
  );
}
