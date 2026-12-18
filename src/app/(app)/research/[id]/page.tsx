import type { Metadata } from "next";
import { ResearchWorkspace } from "@/features/research/research-workspace";

export const metadata: Metadata = { title: "Research" };

export default async function ResearchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ResearchWorkspace id={id} />;
}
