import type { Metadata } from "next";
import { requireSession } from "@/lib/auth/session";
import { ProfileForm } from "@/features/settings/profile-form";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { profile, email } = await requireSession();
  return <ProfileForm profile={profile} email={email} />;
}
