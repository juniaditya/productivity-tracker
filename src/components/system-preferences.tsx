"use client";

import { Check, Loader2 } from "lucide-react";
import { useState } from "react";
import { sheetField } from "@/lib/control-styles";
import { dateKeyInTimeZone, weekRange } from "@/lib/date";
import { formatHours } from "@/lib/format";
import { targetOn } from "@/lib/insight";
import { createClient } from "@/lib/supabase/client";
import type { DailyTarget, UserSettings } from "@/lib/types";

type Preferences = Pick<UserSettings, "timezone" | "gamification_enabled">;

// 1 to 12 hours, in half hours.
const targetChoices = Array.from({ length: 23 }, (_, index) => 60 + index * 30);

export function SystemPreferences({ initialSettings, initialTargets, zones }: { initialSettings: UserSettings; initialTargets: DailyTarget[]; zones: string[] }) {
  const [values, setValues] = useState<Preferences>({ timezone: initialSettings.timezone, gamification_enabled: initialSettings.gamification_enabled });
  const [targets, setTargets] = useState(initialTargets);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");

  async function save(patch: Partial<Preferences>) {
    const previous = values;
    setValues({ ...values, ...patch });
    setState("saving");
    const { error } = await createClient().from("user_settings").update(patch).eq("user_id", initialSettings.user_id);
    if (error) setValues(previous);
    setState(error ? "failed" : "saved");
  }

  const monday = weekRange(dateKeyInTimeZone(new Date(), values.timezone)).start;
  const target = targetOn(targets, monday);

  async function saveTarget(minutes: number) {
    const previous = targets;
    const next = { effective_from: monday, minutes };
    setTargets([...targets.filter((item) => item.effective_from !== monday), next]);
    setState("saving");
    const { error } = await createClient().from("daily_targets").upsert({ user_id: initialSettings.user_id, ...next }, { onConflict: "user_id,effective_from" });
    if (error) setTargets(previous);
    setState(error ? "failed" : "saved");
  }

  return (
    <div className="space-y-4">
      <label className="block text-sm font-medium">
        Target produktif per hari
        <select value={target} disabled={state === "saving"} onChange={(event) => void saveTarget(Number(event.target.value))} aria-describedby="target-note" className={sheetField}>
          {targetChoices.map((minutes) => <option key={minutes} value={minutes}>{formatHours(minutes)}</option>)}
        </select>
        <span id="target-note" className="mt-1.5 block text-xs font-normal text-muted-foreground">{formatHours(target * 7)} per minggu, berlaku mulai minggu ini.</span>
      </label>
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
