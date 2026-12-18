"use client";

import { toast } from "sonner";
import { ApiError } from "./api";

/** True when a limit error says payments are on, so we can offer the pricing page. */
export function canUpgrade(e: unknown) {
  return e instanceof ApiError && e.code === "limit_reached" && Boolean(e.body.upgrade);
}

/** Error toast that adds a "See plans" action on limit errors when paid plans exist. */
export function toastError(e: unknown, fallback = "Something went wrong") {
  const message = e instanceof Error ? e.message : fallback;
  if (canUpgrade(e)) toast.error(message, { action: { label: "See plans", onClick: () => window.location.assign(new URL("/pricing", window.location.origin).href) } });
  else toast.error(message);
}
