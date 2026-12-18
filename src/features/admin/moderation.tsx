"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { AdminPage, Section, Table, when } from "./ui";
import { adminCall, useAdmin } from "./use-admin";

type D = {
  pages: { id: string; title: string | null; public_slug: string; published_at: string | null; word_count: number | null; owner: { email: string | null; display_name: string | null } | null }[];
  actions: { id: string; synthesis_id: string | null; action: string; reason: string | null; created_at: string }[];
};

export function Moderation() {
  const { data, error, reload } = useAdmin<D>("/api/admin/moderation");
  const [target, setTarget] = useState<{ id: string; title: string } | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  async function unpublish() {
    if (!target) return;
    setBusy(true);
    const ok = await adminCall(`/api/admin/moderation/${target.id}`, "POST", { reason }, "Unpublished");
    setBusy(false);
    if (ok) {
      setTarget(null);
      reload();
    }
  }
  return (
    <AdminPage title="Moderation" kicker="public pages">
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!data && !error && <p className="meta">loading…</p>}
      {data && (
        <>
          <Section title={`public pages · ${data.pages.length}`}>
            <Table head={["title", "owner", "published", ""]} empty={!data.pages.length}>
              {data.pages.map((p) => (
                <tr key={p.id}>
                  <td>
                    <a href={`/r/${p.public_slug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-serif hover:underline">
                      {p.title ?? "Untitled"} <ExternalLink className="size-3" />
                    </a>
                    <p className="meta">{(p.word_count ?? 0).toLocaleString()} words</p>
                  </td>
                  <td className="text-xs">{p.owner?.display_name ?? p.owner?.email ?? "—"}</td>
                  <td className="meta">{when(p.published_at)}</td>
                  <td>
                    <Button
                      size="xs"
                      variant="destructive"
                      onClick={() => {
                        setTarget({ id: p.id, title: p.title ?? "Untitled" });
                        setReason("");
                      }}
                    >
                      Unpublish
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
          </Section>
          <Section title="recent actions">
            <Table head={["action", "synthesis", "reason", "when"]} empty={!data.actions.length}>
              {data.actions.map((a) => (
                <tr key={a.id}>
                  <td className="font-mono text-xs">{a.action}</td>
                  <td className="font-mono text-xs">{a.synthesis_id?.slice(0, 8) ?? "deleted"}</td>
                  <td className="text-xs">{a.reason}</td>
                  <td className="meta">{when(a.created_at)}</td>
                </tr>
              ))}
            </Table>
          </Section>
        </>
      )}
      <Dialog open={!!target} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Unpublish “{target?.title}”</DialogTitle>
            <DialogDescription>The page becomes private immediately. The owner is told why, in the app and by email.</DialogDescription>
          </DialogHeader>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (shown to the owner)" rows={3} aria-label="Reason" />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={reason.trim().length < 3 || busy} onClick={unpublish}>
              {busy ? "Unpublishing…" : "Unpublish"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </AdminPage>
  );
}
