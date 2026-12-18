import type { Metadata } from "next";
import { KnowledgeMap } from "@/features/library/knowledge-map";

export const metadata: Metadata = { title: "Knowledge map" };

export default function MapPage() {
  return <KnowledgeMap />;
}
