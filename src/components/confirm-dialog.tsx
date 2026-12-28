"use client";

import { useSyncExternalStore } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * The app's own confirm dialog, used instead of the browser's confirm()/alert().
 * Call it from anywhere and await the answer:
 *
 *   if (!(await confirmDialog({ title: "Delete this research?", destructive: true }))) return;
 *
 * One <ConfirmHost/> is mounted in the root layout.
 */
export type ConfirmOptions = {
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button, for deletes and other actions that can't be undone. */
  destructive?: boolean;
};

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

let current: Pending | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function confirmDialog(opts: ConfirmOptions): Promise<boolean> {
  // A second request while one is open answers the first with "no".
  current?.resolve(false);
  return new Promise((resolve) => {
    current = { ...opts, resolve };
    emit();
  });
}

function settle(ok: boolean) {
  const c = current;
  current = null;
  emit();
  c?.resolve(ok);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function ConfirmHost() {
  const c = useSyncExternalStore(subscribe, () => current, () => null);
  return (
    <Dialog open={c !== null} onOpenChange={(open) => !open && settle(false)}>
      <DialogContent className="sm:max-w-md" showCloseButton={false}>
        {c && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                {c.destructive && <TriangleAlert className="size-4 text-destructive" />}
                {c.title}
              </DialogTitle>
              {c.body && <DialogDescription>{c.body}</DialogDescription>}
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => settle(false)} autoFocus>
                {c.cancelLabel ?? "Cancel"}
              </Button>
              <Button variant={c.destructive ? "destructive" : "default"} onClick={() => settle(true)}>
                {c.confirmLabel ?? (c.destructive ? "Delete" : "Continue")}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
