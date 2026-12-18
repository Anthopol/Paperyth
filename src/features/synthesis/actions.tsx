"use client";

import type { SynthesisData } from "./types";

/**
 * Toolbar slot for Listen / Quiz / Share / PDF. Each feature module adds its
 * button here as it lands (M6, M8, M10).
 */
export function SynthesisActions({ data, onChanged }: { data: SynthesisData; onChanged: () => void }) {
  void data;
  void onChanged;
  return null;
}
