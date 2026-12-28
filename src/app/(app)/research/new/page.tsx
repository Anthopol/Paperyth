import type { Metadata } from "next";
import { requireSession } from "@/lib/auth/session";
import { NewResearchForm } from "@/features/research/new-research-form";
import { getEntitlements } from "@/lib/entitlements";

export const metadata: Metadata = { title: "New research" };

export default async function NewResearchPage() {
  const { userId, profile } = await requireSession();
  const ent = await getEntitlements(userId);
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 md:px-8 md:py-12">
      <p className="kicker">new research</p>
      <h1 className="mt-1 font-serif text-3xl md:text-4xl">What do you want to understand?</h1>
      <p className="mt-2 font-serif text-muted-foreground">
        Describe an idea in your own words. Paperyth turns it into a search plan, finds real papers and proposes a set
        for you to curate.
      </p>
      <NewResearchForm defaultLevel={profile.default_level} defaultLength={profile.default_length} maxLength={ent.max_length} />
    </div>
  );
}
