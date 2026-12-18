import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { MarkAllRead } from "@/features/settings/mark-all-read";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const supabase = await createClient();
  const { data } = await supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(100);
  const items = (data ?? []) as { id: string; kind: string; body: string; read_at: string | null; created_at: string }[];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-serif text-xl">Notifications</h2>
        {items.some((n) => !n.read_at) && <MarkAllRead />}
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing here yet.</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {items.map((n) => (
            <li key={n.id} className="px-3 py-2.5">
              <p className="meta">
                {n.kind} · {new Date(n.created_at).toLocaleString()} {!n.read_at && <span className="text-cite">· new</span>}
              </p>
              <p className="mt-0.5 text-sm">{n.body}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
