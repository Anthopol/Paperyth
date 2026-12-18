"use client";

import { ReadAloud } from "@/features/audio/read-aloud";
import type { SynthesisData } from "./types";

/** Toolbar: Listen / Quiz / Share / PDF. */
export function SynthesisActions({ data, onChanged }: { data: SynthesisData; onChanged: () => void }) {
  void onChanged;
  return <ReadAloud ownerType="synthesis" ownerId={data.synthesis.id} title={data.synthesis.title} />;
}
