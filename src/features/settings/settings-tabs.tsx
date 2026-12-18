"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function SettingsTabs({ payments }: { payments: boolean }) {
  const pathname = usePathname();
  const tabs = [
    ["/settings", "Profile"],
    ["/settings/security", "Security"],
    ["/settings/usage", "Usage"],
    ["/settings/notifications", "Notifications"],
    ...(payments ? [["/settings/billing", "Billing"]] : []),
  ];
  return (
    <nav className="mt-4 flex gap-1 overflow-x-auto border-b" aria-label="Settings sections">
      {tabs.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 border-transparent px-3 py-2 font-mono text-xs whitespace-nowrap text-muted-foreground hover:text-foreground",
            pathname === href && "border-cite text-foreground",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
