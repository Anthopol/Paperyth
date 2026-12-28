import type { Metadata } from "next";
import { requireSession } from "@/lib/auth/session";
import { ProfileForm } from "@/features/settings/profile-form";
import { getEntitlements } from "@/lib/entitlements";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { userId, profile, email } = await requireSession();
  const ent = await getEntitlements(userId);
  return <ProfileForm profile={profile} email={email} maxLength={ent.max_length} />;
}
