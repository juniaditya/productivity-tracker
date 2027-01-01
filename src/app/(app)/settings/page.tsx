import { Download } from "lucide-react";
import { BackupPanel } from "@/components/backup-panel";
import { CategoryManager } from "@/components/category-manager";
import { SignOutButton } from "@/components/sign-out-button";
import { SystemPreferences } from "@/components/system-preferences";
import { ThemeToggle } from "@/components/theme-toggle";
import androidApp from "@/lib/android-app.json";
import { sheetButton } from "@/lib/control-styles";
import { createClient } from "@/lib/supabase/server";
import type { Category, DailyTarget, UserSettings } from "@/lib/types";

export default async function SettingsPage() {
  const supabase = await createClient();
  const [{ data: userData }, { data: settings, error: settingsError }, { data: categories, error: categoriesError }, { data: targets, error: targetsError }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("user_settings").select("user_id,timezone,day_cutoff,gamification_enabled").maybeSingle(),
    supabase.from("categories").select("id,user_id,name,color,classification,sort_order,is_active").order("sort_order"),
    supabase.from("daily_targets").select("effective_from,minutes"),
  ]);
  const error = settingsError ?? categoriesError ?? targetsError;
  if (error) throw new Error(error.message);

  const userId = userData.user?.id ?? "";
  const userSettings = (settings ?? {
    user_id: userId,
    timezone: "Asia/Makassar",
    day_cutoff: "23:59:59",
    gamification_enabled: true,
  }) as UserSettings;
  // Listed on the server so the page and the browser show the same names.
  const zones = [...new Set([userSettings.timezone, ...Intl.supportedValuesOf("timeZone"), "UTC"])].sort();
  const card = "rounded-xl border border-border bg-card p-4 sm:p-5";

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-3 py-4 sm:px-6 sm:py-6">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

      <section className={`${card} flex items-center justify-between gap-4`}>
        <h2 className="font-semibold">Tampilan</h2>
        <ThemeToggle />
      </section>

      <section className={card} aria-label="Preferensi"><SystemPreferences initialSettings={userSettings} initialTargets={(targets ?? []) as DailyTarget[]} zones={zones} /></section>

      <section className={card}><CategoryManager userId={userId} initialCategories={(categories ?? []) as Category[]} /></section>

      <section className={card} aria-label="Backup"><BackupPanel /></section>

      <div className="lg:hidden"><SignOutButton /></div>

      <section className={`${card} flex items-center justify-between gap-4`}>
        <div>
          <h2 className="font-semibold">Aplikasi Android</h2>
          <p className="text-sm text-muted-foreground">Versi {androidApp.version} · {androidApp.size}</p>
        </div>
        <a href={androidApp.file} download className={`${sheetButton} shrink-0 border border-border hover:bg-muted`}><Download className="size-4" aria-hidden="true" /> Unduh</a>
      </section>
    </div>
  );
}
