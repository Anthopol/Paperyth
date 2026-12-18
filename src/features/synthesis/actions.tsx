"use client";

import Link from "next/link";
import { GraduationCap } from "lucide-react";
import { ReadAloud } from "@/features/audio/read-aloud";
import { ShareDialog } from "@/features/sharing/share-dialog";
import { PdfDialog } from "@/features/pdf/pdf-dialog";
import { buttonVariants } from "@/components/ui/button";
import type { SynthesisData } from "./types";

/** Toolbar: Listen / Quiz / Share / PDF. */
export function SynthesisActions({ data, onChanged }: { data: SynthesisData; onChanged: () => void }) {
  return (
    <>
      <ReadAloud ownerType="synthesis" ownerId={data.synthesis.id} title={data.synthesis.title} />
      <Link href={`/research/${data.collection.id}/quiz`} className={buttonVariants({ size: "sm", variant: "outline" })}>
        <GraduationCap /> Quiz
      </Link>
      <ShareDialog collectionId={data.collection.id} visibility={data.synthesis.visibility} slug={data.synthesis.public_slug} onChanged={onChanged} />
      <PdfDialog data={data} />
    </>
  );
}
