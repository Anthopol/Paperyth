"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Runs an async action at most once at a time. `pending` drives the button's
 * busy state; calls made while one is running are ignored (no double submits,
 * even from two clicks in the same frame). `onSubmit` is a ready form handler.
 */
export function useAction<A extends unknown[]>(fn: (...args: A) => Promise<unknown> | unknown) {
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });

  const run = useCallback(async (...args: A) => {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    try {
      await fnRef.current(...args);
    } finally {
      lock.current = false;
      setPending(false);
    }
  }, []);

  const onSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      void (run as (...a: unknown[]) => Promise<void>)(e);
    },
    [run],
  );

  return { run, pending, onSubmit };
}
