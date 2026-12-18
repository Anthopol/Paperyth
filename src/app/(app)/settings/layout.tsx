import { SettingsTabs } from "@/features/settings/settings-tabs";
import { getSettings } from "@/lib/settings";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const s = await getSettings();
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:px-8">
      <p className="kicker">settings</p>
      <h1 className="mt-1 font-serif text-3xl">Settings</h1>
      <SettingsTabs payments={s.payments_enabled} />
      <div className="mt-6">{children}</div>
    </div>
  );
}
