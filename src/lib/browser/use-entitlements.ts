"use client";

import { useEffect, useState } from "react";
import { api } from "./api";

/** What the signed-in user's plan allows (same shape as the server's Entitlements). */
export type ClientEntitlements = {
  max_length: "short" | "medium" | "long";
  podcast_mode: boolean;
  public_pages: boolean;
  uploads_per_month: number;
  cloud_audio_mb: number;
  quiz_generations_per_day: number;
  syntheses_per_day: number;
  syntheses_per_month: number;
};

let cache: Promise<ClientEntitlements | null> | null = null;

/** Loads the entitlements once per page load (shared by every component). null while loading or signed out. */
export function useEntitlements(enabled = true): ClientEntitlements | null {
  const [ent, setEnt] = useState<ClientEntitlements | null>(null);
  useEffect(() => {
    if (!enabled) return; // e.g. a signed-out visitor on a public page
    cache ??= api<{ entitlements: ClientEntitlements }>("/api/me")
      .then((r) => r.entitlements)
      .catch(() => {
        cache = null;
        return null;
      });
    let live = true;
    void cache.then((e) => live && setEnt(e));
    return () => {
      live = false;
    };
  }, [enabled]);
  return ent;
}
