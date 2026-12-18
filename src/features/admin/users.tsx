"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { AdminPage, Table, when } from "./ui";
import { useAdmin } from "./use-admin";

type U = { id: string; email: string | null; display_name: string | null; username: string | null; role: string; suspended: boolean; created_at: string; plan: { plan_id: string; status: string; overrides: Record<string, unknown> } | null };

export function UsersList() {
  const [q, setQ] = useState("");
  const [deb, setDeb] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDeb(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const { data, error } = useAdmin<{ users: U[] }>(`/api/admin/users?q=${encodeURIComponent(deb)}`);
  return (
    <AdminPage title="Users">
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="email, name or username" className="pl-8" aria-label="Search users" />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Table head={["user", "plan", "role", "status", "joined"]} empty={data?.users.length === 0}>
        {data?.users.map((u) => (
          <tr key={u.id}>
            <td>
              <Link href={`/admin/users/${u.id}`} className="hover:underline">
                {u.display_name ?? u.email ?? u.id}
              </Link>
              <p className="meta">{u.email}</p>
            </td>
            <td className="font-mono text-xs">
              {u.plan?.plan_id ?? "free"}
              {u.plan && Object.keys(u.plan.overrides ?? {}).length > 0 && <span className="ml-1 text-warn">+custom</span>}
            </td>
            <td className="font-mono text-xs">{u.role}</td>
            <td className="text-xs">{u.suspended ? <span className="text-destructive">suspended</span> : "active"}</td>
            <td className="meta">{when(u.created_at)}</td>
          </tr>
        ))}
      </Table>
    </AdminPage>
  );
}
