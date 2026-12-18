"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminPage, Table, when } from "./ui";
import { useAdmin } from "./use-admin";

type E = { id: number | string; action: string; target: string | null; details: Record<string, unknown> | null; created_at: string; admin: { email: string | null; display_name: string | null } | null };

export function AuditLog() {
  const [page, setPage] = useState(0);
  const [action, setAction] = useState("");
  const { data, error } = useAdmin<{ entries: E[] }>(`/api/admin/audit?page=${page}&action=${encodeURIComponent(action.trim())}`);
  return (
    <AdminPage title="Audit log" kicker="every admin action">
      <Input
        value={action}
        onChange={(e) => {
          setAction(e.target.value);
          setPage(0);
        }}
        placeholder="filter by action prefix, e.g. user. or setting."
        className="max-w-sm font-mono text-xs"
        aria-label="Filter by action"
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!data && !error && <p className="meta">loading…</p>}
      <Table head={["when", "admin", "action", "target", "details"]} empty={data?.entries.length === 0}>
        {data?.entries.map((e) => (
          <tr key={e.id}>
            <td className="meta whitespace-nowrap">{when(e.created_at)}</td>
            <td className="text-xs">{e.admin?.display_name ?? e.admin?.email ?? "—"}</td>
            <td className="font-mono text-xs">{e.action}</td>
            <td className="max-w-40 truncate font-mono text-xs">{e.target}</td>
            <td className="max-w-md">
              <code className="line-clamp-2 text-[11px] break-all text-muted-foreground">{e.details ? JSON.stringify(e.details) : ""}</code>
            </td>
          </tr>
        ))}
      </Table>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>
          Newer
        </Button>
        <span className="meta">page {page + 1}</span>
        <Button size="sm" variant="outline" disabled={(data?.entries.length ?? 0) < 100} onClick={() => setPage(page + 1)}>
          Older
        </Button>
      </div>
    </AdminPage>
  );
}
