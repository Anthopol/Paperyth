"use client";

import { useEffect, useState } from "react";
import { PipelineEngine, type EngineView } from "./pipeline-engine";

export type { Pause } from "./pipeline-engine";

/** React binding for the PipelineEngine (see pipeline-engine.ts). */
export function usePipeline(id: string) {
  const [view, setView] = useState<EngineView>({ state: null, loadError: null, activity: null, pause: null, error: null, running: false });
  const [engine] = useState(() => new PipelineEngine(id, (v) => setView(v)));

  useEffect(() => {
    void engine.start();
    return () => engine.dispose();
  }, [engine]);

  return {
    ...view,
    refresh: () => engine.refresh(),
    drive: () => engine.drive(),
    retryNow: () => engine.retryNow(),
    continueDiscovery: () => engine.continueDiscovery(),
  };
}
