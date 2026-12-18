import { cn } from "@/lib/utils";

export function AdminPage({ title, kicker, children, actions }: { title: string; kicker?: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b pb-4">
        <div>
          <p className="kicker">{kicker ?? "admin"}</p>
          <h1 className="mt-1 font-serif text-2xl md:text-3xl">{title}</h1>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "warn" | "ok" }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="kicker">{label}</p>
      <p className={cn("mt-1 font-mono text-2xl tabular-nums", tone === "warn" && "text-warn", tone === "ok" && "text-ok")}>{value}</p>
      {sub && <p className="meta mt-1">{sub}</p>}
    </div>
  );
}

export function Table({ head, children, empty }: { head: string[]; children: React.ReactNode; empty?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <thead className="bg-muted/40 text-left">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="kicker px-3 py-2 font-normal">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-t [&>tr>td]:px-3 [&>tr>td]:py-2 [&>tr>td]:align-top">{children}</tbody>
      </table>
      {empty && <p className="meta px-3 py-6 text-center">nothing here</p>}
    </div>
  );
}

export function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="kicker">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export const when = (s: string | null | undefined) => (s ? new Date(s).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—");
