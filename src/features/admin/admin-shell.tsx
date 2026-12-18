"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, Bot, CreditCard, FileWarning, Gauge, KeyRound, ListChecks, Mail, Settings2, Tags, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/shell/theme-toggle";

const ITEMS = [
  { href: "/admin", label: "Dashboard", icon: Gauge, exact: true },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/invites", label: "Invites", icon: Mail },
  { href: "/admin/ai", label: "AI providers", icon: Bot },
  { href: "/admin/plans", label: "Plans & pricing", icon: Tags },
  { href: "/admin/payments", label: "Payments", icon: CreditCard },
  { href: "/admin/settings", label: "Settings & flags", icon: Settings2 },
  { href: "/admin/moderation", label: "Moderation", icon: FileWarning },
  { href: "/admin/audit", label: "Audit log", icon: ListChecks },
  { href: "/admin/security", label: "Security", icon: KeyRound },
];

/** Admin shell: same paper-and-ink identity as the app, with an instrument-panel nav. */
export function AdminShell({ children, via, needsRecovery }: { children: React.ReactNode; via: "aal2" | "step_up"; needsRecovery: boolean }) {
  const pathname = usePathname();
  const active = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 flex h-12 items-center gap-3 border-b bg-background/90 px-3 backdrop-blur md:px-4">
        <Link href="/research/new" className="meta inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeft className="size-3" /> app
        </Link>
        <span className="font-mono text-sm tracking-tight">
          paperyth<span className="text-cite">.</span>
          <span className="ml-1.5 rounded-sm border border-cite/50 px-1 text-[10px] tracking-widest text-cite uppercase">admin</span>
        </span>
        <span className={cn("meta ml-auto", via === "step_up" && "text-warn")}>{via === "aal2" ? "2fa ✓" : "step-up (15 min)"}</span>
        <ThemeToggle />
      </header>
      {needsRecovery && (
        <div className="border-b border-warn/40 bg-warn/10 px-4 py-2 text-sm">
          Finish admin security: <Link href="/admin/security" className="underline">save your recovery codes</Link>.
        </div>
      )}
      <div className="flex flex-1">
        <nav aria-label="Admin" className="sticky top-12 hidden h-[calc(100dvh-3rem)] w-56 shrink-0 flex-col gap-0.5 overflow-y-auto border-r bg-sidebar p-2 md:flex">
          {ITEMS.map(({ href, label, icon: Icon, exact }) => (
            <Link
              key={href}
              href={href}
              aria-current={active(href, exact) ? "page" : undefined}
              className={cn("flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground", active(href, exact) && "bg-sidebar-accent font-medium text-sidebar-foreground")}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          ))}
        </nav>
        <div className="min-w-0 flex-1">
          <nav aria-label="Admin sections" className="flex gap-1 overflow-x-auto border-b px-3 py-2 md:hidden">
            {ITEMS.map(({ href, label, exact }) => (
              <Link key={href} href={href} className={cn("shrink-0 rounded-md px-2 py-1 text-xs whitespace-nowrap text-muted-foreground", active(href, exact) && "bg-muted text-foreground")}>
                {label}
              </Link>
            ))}
          </nav>
          <main id="main">{children}</main>
        </div>
      </div>
    </div>
  );
}
