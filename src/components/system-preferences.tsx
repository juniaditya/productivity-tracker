"use client";

import { Check, Loader2 } from "lucide-react";
import { useState } from "react";
import { sheetField } from "@/lib/control-styles";
import { createClient } from "@/lib/supabase/client";
import type { UserSettings } from "@/lib/types";

type Preferences = Pick<UserSettings, "timezone" | "gamification_enabled">;

export function SystemPreferences({ initialSettings, zones }: { initialSettings: UserSettings; zones: string[] }) {
  const [values, setValues] = useState<Preferences>({ timezone: initialSettings.timezone, gamification_enabled: initialSettings.gamification_enabled });
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");

  async function save(patch: Partial<Preferences>) {
    const previous = values;
    setValues({ ...values, ...patch });
    setState("saving");
    const { error } = await createClient().from("user_settings").update(patch).eq("user_id", initialSettings.user_id);
    if (error) setValues(previous);
    setState(error ? "failed" : "saved");
  }

  return (
    <div className="space-y-4">
      <label className="block text-sm font-medium">
        Zona waktu
        <select value={values.timezone} disabled={state === "saving"} onChange={(event) => void save({ timezone: event.target.value })} className={sheetField}>
          {zones.map((zone) => <option key={zone} value={zone}>{zone.replaceAll("_", " ")}</option>)}
        </select>
      </label>
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 text-sm font-medium">
        Reward di Insight
        <input type="checkbox" checked={values.gamification_enabled} disabled={state === "saving"} onChange={(event) => void save({ gamification_enabled: event.target.checked })} className="size-6 accent-[var(--primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" />
      </label>
      <p role="status" className="flex min-h-5 items-center gap-1.5 text-xs font-medium">
        {state === "saving" ? <><Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Menyimpan</> : null}
        {state === "saved" ? <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300"><Check className="size-4" aria-hidden="true" /> Tersimpan</span> : null}
        {state === "failed" ? <span className="text-rose-700 dark:text-rose-300">Gagal tersimpan. Coba lagi.</span> : null}
      </p>
    </div>
  );
}
