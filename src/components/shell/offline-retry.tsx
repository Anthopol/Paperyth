"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/** Reloads when the connection comes back, or on demand. */
export function OfflineRetry() {
  useEffect(() => {
    const back = () => window.location.reload();
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, []);
  return (
    <div className="flex gap-2">
      <Button onClick={() => window.location.reload()}>Try again</Button>
      <Button variant="outline" onClick={() => history.back()}>
        Go back
      </Button>
    </div>
  );
}
