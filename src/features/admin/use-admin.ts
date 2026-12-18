"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/browser/api";

/** Loads an admin endpoint; `reload()` refetches. */
export function useAdmin<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!url) return;
    let live = true;
    api<T>(url)
      .then((d) => live && (setData(d), setError(null)))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [url, n]);
  return { data, error, reload: () => setN((x) => x + 1) };
}

/** A mutation with a toast; resolves to the response or null on error. */
export async function adminCall<T = unknown>(url: string, method: string, body?: unknown, success?: string): Promise<T | null> {
  try {
    const r = await api<T>(url, { method, body: body ?? (method === "GET" ? undefined : {}) });
    if (success) toast.success(success);
    return r;
  } catch (e) {
    toast.error((e as Error).message);
    return null;
  }
}
