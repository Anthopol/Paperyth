import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen, FilePlus2, Network, RotateCcw } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getEntitlements, usageNow } from "@/lib/entitlements";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Home" };

type Row = { id: string; topic: string; status: string; length: string; updated_at: string; syntheses: { title: string | null } | { title: string | null }[] | null };

const STATUS: Record<string, { label: string; tone: string }> = {
  draft: { label: "draft", tone: "text-muted-foreground" },
  discovering: { label: "finding papers", tone: "text-cite" },
  curating: { label: "waiting for you", tone: "text-warn" },
  writing: { label: "writing", tone: "text-cite" },
  paused: { label: "paused", tone: "text-warn" },
  ready: { label: "ready", tone: "text-ok" },
  error: { label: "needs attention", tone: "text-destructive" },
};

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

/** The signed-in home: pick up where you left off, what's due, what's left this month. */
export default async function HomePage() {
  const { userId, profile } = await requireSession();
  const supabase = await createClient();
  const now = new Date().toISOString();
  const [{ data: recent }, { count: total }, { count: due }, ent, monthUsed] = await Promise.all([
    supabase.from("collections").select("id, topic, status, length, updated_at, syntheses(title)").order("updated_at", { ascending: false }).limit(6),
    supabase.from("collections").select("id", { count: "exact", head: true }),
    supabase.from("review_items").select("question_id", { count: "exact", head: true }).lte("due_at", now),
    getEntitlements(userId),
    usageNow(userId, "syntheses_per_month"),
  ]);
  const rows = (recent ?? []) as Row[];
  const inProgress = rows.filter((r) => r.status !== "ready" && r.status !== "draft");
  const monthMax = ent.syntheses_per_month;
  const left = monthMax < 0 ? "unlimited" : String(Math.max(0, monthMax - monthUsed));
  const name = (profile.display_name ?? "").split(" ")[0];
  const title = (r: Row) => (Array.isArray(r.syntheses) ? r.syntheses[0]?.title : r.syntheses?.title) ?? r.topic;

  return (
    <div className="mx-auto max-w-5xl space-y-10 px-4 py-8 md:px-8 md:py-10">
      <header className="space-y-2">
        <p className="kicker">home</p>
        <h1 className="font-serif text-3xl leading-tight md:text-4xl">
          {greeting()}
          {name ? `, ${name}` : ""}.
        </h1>
        <p className="max-w-xl font-serif text-lg text-muted-foreground">
          {inProgress.length ? `${inProgress.length} research ${inProgress.length === 1 ? "is" : "are"} in progress.` : "What would you like to understand today?"}
        </p>
        <div className="flex flex-wrap gap-2 pt-2">
          <Link href="/research/new" className={buttonVariants({ size: "lg" })}>
            <FilePlus2 /> New research
          </Link>
          {(due ?? 0) > 0 && (
            <Link href="/review" className={buttonVariants({ size: "lg", variant: "outline" })}>
              <RotateCcw /> Review {due} due
            </Link>
          )}
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["research", String(total ?? 0)],
          ["in progress", String(inProgress.length)],
          ["due for review", String(due ?? 0)],
          ["left this month", left],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg border bg-card px-3 py-2.5">
            <dt className="meta uppercase">{k}</dt>
            <dd className="mt-0.5 font-mono text-xl">{v}</dd>
          </div>
        ))}
      </dl>

      <section className="space-y-3" aria-labelledby="recent">
        <div className="flex items-baseline justify-between">
          <h2 id="recent" className="font-serif text-xl">
            Pick up where you left off
          </h2>
          <Link href="/library" className="meta inline-flex items-center gap-1 hover:text-foreground">
            library <ArrowRight className="size-3" />
          </Link>
        </div>
        {rows.length === 0 ? (
          <div className="rounded-lg border border-dashed p-8 text-center">
            <p className="font-serif text-lg">Your research will appear here.</p>
            <p className="meta mt-1">Start with an idea, a question, or a thesis you want to test.</p>
          </div>
        ) : (
          <ul className="divide-y rounded-lg border bg-card">
            {rows.map((r) => {
              const st = STATUS[r.status] ?? STATUS.draft;
              return (
                <li key={r.id}>
                  <Link href={`/research/${r.id}`} className="flex items-start gap-3 px-3 py-3 hover:bg-muted/50">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-serif">{title(r)}</p>
                      <p className="meta mt-0.5">
                        <span className={st.tone}>{st.label}</span> · {r.length} · {ago(r.updated_at)}
                      </p>
                    </div>
                    <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="grid gap-3 md:grid-cols-3" aria-label="Shortcuts">
        {[
          { href: "/library", icon: BookOpen, title: "Library", body: "Everything you've researched, searchable, with tags and notes." },
          { href: "/map", icon: Network, title: "Knowledge map", body: "See how your papers and ideas connect across research." },
          { href: "/review", icon: RotateCcw, title: "Review", body: "Short spaced-repetition sessions so what you read stays with you." },
        ].map(({ href, icon: Icon, title: t, body }) => (
          <Link key={href} href={href} className={cn("group rounded-lg border bg-card p-4 transition-colors hover:border-cite/50")}>
            <Icon className="size-4 text-cite" />
            <p className="mt-2 font-medium">{t}</p>
            <p className="mt-1 text-sm text-muted-foreground">{body}</p>
          </Link>
        ))}
      </section>
    </div>
  );
}
