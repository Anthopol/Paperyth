import { Suspense } from "react";
import type { Metadata } from "next";
import { LibraryView } from "@/features/library/library-view";
import { getSetting } from "@/lib/settings";

export const metadata: Metadata = { title: "Library" };

export default async function LibraryPage() {
  const semantic = await getSetting("flag_semantic_search");
  return (
    <Suspense>
      <LibraryView semantic={semantic} />
    </Suspense>
  );
}
