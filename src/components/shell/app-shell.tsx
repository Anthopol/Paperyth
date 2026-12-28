"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, LogOut, Search, Shield } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";
import { NAV, ADMIN_NAV } from "./nav";
import { Button } from "@/components/ui/button";

type Props = {
  user: { name: string; email: string | null; isAdmin: boolean };
  unread: number;
  children: React.ReactNode;
};

export function AppShell({ user, unread, children }: Props) {
  const pathname = usePathname();
  const items = user.isAdmin ? [...NAV, ADMIN_NAV] : [...NAV];
  const active = (href: string) => pathname === href || pathname.startsWith(href + "/");

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="no-print sticky top-0 z-30 flex h-12 items-center gap-3 border-b bg-background/90 px-3 backdrop-blur md:px-4">
        <Logo />
        <form action="/library" className="ml-2 hidden flex-1 md:block md:max-w-md">
          <label className="relative block">
            <span className="sr-only">Search your library</span>
            <Search className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              name="q"
              placeholder="Search titles, text, tags, notes, papers…"
              className="h-8 w-full rounded-md border bg-card pr-2 pl-8 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            />
          </label>
        </form>
        <div className="ml-auto flex items-center gap-1">
          <Link
            href="/settings/notifications"
            aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}
            className="relative inline-flex size-8 items-center justify-center rounded-md hover:bg-muted"
          >
            <Bell className="size-4" />
            {unread > 0 && (
              <span className="absolute top-1 right-1 min-w-3.5 rounded-full bg-cite px-1 font-mono text-[9px] leading-3.5 text-cite-foreground">
                {unread}
              </span>
            )}
          </Link>
          {user.isAdmin && (
            <Link
              href="/admin"
              aria-label="Admin panel"
              title="Admin panel"
              className="inline-flex size-8 items-center justify-center rounded-md text-cite hover:bg-muted md:hidden"
            >
              <Shield className="size-4" />
            </Link>
          )}
          <ThemeToggle />
          <span className="meta hidden max-w-40 truncate px-2 lg:inline" title={user.email ?? undefined}>
            {user.name}
          </span>
          <form action="/auth/signout" method="post">
            <Button variant="ghost" size="icon-sm" type="submit" aria-label="Sign out">
              <LogOut />
            </Button>
          </form>
        </div>
      </header>

      <div className="flex flex-1">
        <nav aria-label="Main" className="no-print sticky top-12 hidden h-[calc(100dvh-3rem)] w-52 shrink-0 flex-col gap-0.5 border-r bg-sidebar p-2 md:flex">
          {items.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={active(href) ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground",
                active(href) && "bg-sidebar-accent font-medium text-sidebar-foreground",
              )}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          ))}
          <div className="mt-auto px-2.5 pb-1">
            <p className="meta leading-relaxed">paperyth v0.1</p>
          </div>
        </nav>

        <main id="main" className="min-w-0 flex-1 pb-20 md:pb-0">{children}</main>
      </div>

      <nav aria-label="Main" className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t bg-background/95 backdrop-blur md:hidden">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={active(href) ? "page" : undefined}
            className={cn("flex flex-col items-center gap-0.5 py-2 text-[10px] text-muted-foreground", active(href) && "text-foreground")}
          >
            <Icon className="size-5" />
            <span className="font-mono">{label === "New research" ? "New" : label.split(" ")[0]}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
