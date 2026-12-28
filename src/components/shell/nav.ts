import { BookOpen, FilePlus2, House, Network, RotateCcw, Settings, Shield } from "lucide-react";

export const NAV = [
  { href: "/home", label: "Home", icon: House },
  { href: "/research/new", label: "New research", icon: FilePlus2 },
  { href: "/library", label: "Library", icon: BookOpen },
  { href: "/map", label: "Knowledge map", icon: Network },
  { href: "/review", label: "Review", icon: RotateCcw },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export const ADMIN_NAV = { href: "/admin", label: "Admin", icon: Shield } as const;
