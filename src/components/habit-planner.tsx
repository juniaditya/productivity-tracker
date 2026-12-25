"use client";

import { Archive, ArrowDown, ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, Loader2, Pencil, Plus, RotateCcw } from "lucide-react";
import { type FormEvent, useState } from "react";
import { ColorPicker } from "@/components/color-picker";
import { Sheet } from "@/components/sheet";
import { colorPresets } from "@/lib/constants";
import { sheetButton, sheetField } from "@/lib/control-styles";
import { dateKeyInTimeZone, formatDateKey, monthRange, shiftDateKey, weekRange } from "@/lib/date";
import { textColor } from "@/lib/format";
import { moveItem } from "@/lib/order";
import { createClient } from "@/lib/supabase/client";
import type { Habit, HabitCheck } from "@/lib/types";

const HABIT_COLUMNS = "id,user_id,name,color,completion_mode,weekly_target,monthly_target,sort_order,is_active";

type Props = {
  userId: string;
  timezone: string;
  initialToday: string;
  initialHabits: Habit[];
  initialChecks: Array<Pick<HabitCheck, "habit_id" | "check_date" | "checked">>;
};

type Draft = { id: string | null; name: string; color: string; weekly: number; monthly: number };

const recordKey = (habitId: string, date: string) => `${habitId}:${date}`;
const dayLabel = (date: string) => formatDateKey(date, { year: undefined });

function toKeys(checks: Props["initialChecks"]) {
  return checks.filter((check) => check.checked).map((check) => recordKey(check.habit_id, check.check_date));
}

function monthDays(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const { start, end } = monthRange(year, monthNumber - 1);
  return Array.from({ length: Number(end.slice(8)) }, (_, index) => shiftDateKey(start, index));
}

export function HabitPlanner({ userId, timezone, initialToday, initialHabits, initialChecks }: Props) {
  const [all, setAll] = useState(initialHabits);
  const [checked, setChecked] = useState(() => new Set(toKeys(initialChecks)));
  // Months whose checks are in memory; the first load covers this month and this week.
  const [loadedMonths, setLoadedMonths] = useState(() => new Set([initialToday.slice(0, 7)]));
  const [date, setDate] = useState(initialToday);
  const [pending, setPending] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);

  const today = dateKeyInTimeZone(new Date(), timezone);
  const habits = all.filter((habit) => habit.is_active);
  const archived = all.filter((habit) => !habit.is_active);
  const month = date.slice(0, 7);
  const days = monthDays(month);
  const week = weekRange(date);
  const weekDays = Array.from({ length: 7 }, (_, index) => shiftDateKey(week.start, index));
  const monthLabel = formatDateKey(`${month}-01`, { weekday: undefined, day: undefined });

  const isChecked = (habit: Habit, day: string) => checked.has(recordKey(habit.id, day));
  const count = (habit: Habit, list: string[]) => list.filter((day) => isChecked(habit, day)).length;

  const monthDone = habits.reduce((sum, habit) => sum + count(habit, days), 0);
  const monthTarget = habits.reduce((sum, habit) => sum + (habit.monthly_target ?? 0), 0);
  const monthPercent = monthTarget ? Math.min(100, Math.round((monthDone / monthTarget) * 100)) : 0;
  const dayDone = habits.filter((habit) => isChecked(habit, date)).length;

  async function goTo(next: string) {
    if (loading || next > today) return;
    const nextWeek = weekRange(next);
    // The week progress of a date near a month edge also needs the neighbouring month.
    const missing = [...new Set([next, nextWeek.start, nextWeek.end].map((day) => day.slice(0, 7)))]
      .filter((key) => !loadedMonths.has(key) && `${key}-01` <= today);
    if (missing.length) {
      setLoading(true);
      setError(null);
      const range = [...missing].sort();
      const { data, error: loadError } = await createClient()
        .from("habit_checks")
        .select("habit_id,check_date,checked")
        .gte("check_date", `${range[0]}-01`)
        .lte("check_date", monthDays(range[range.length - 1]).at(-1) ?? next);
      setLoading(false);
      if (loadError) {
        setError("Data gagal dimuat. Coba lagi.");
        return;
      }
      setChecked((current) => new Set([...current, ...toKeys((data ?? []) as Props["initialChecks"])]));
      setLoadedMonths((current) => new Set([...current, ...missing]));
    }
    setDate(next);
  }

  function goToMonth(step: -1 | 1) {
    const [year, monthNumber] = month.split("-").map(Number);
    const { start, end } = monthRange(year, monthNumber - 1 + step);
    if (start <= today) void goTo(end < today ? end : today);
  }

  async function toggle(habit: Habit, day: string) {
    const key = recordKey(habit.id, day);
    if (pending.has(key) || day > today) return;
    const on = !checked.has(key);
    const apply = (value: boolean) => setChecked((current) => {
      const next = new Set(current);
      if (value) next.add(key); else next.delete(key);
      return next;
    });
    setPending((current) => new Set([...current, key]));
    setError(null);
    apply(on);
    const table = createClient().from("habit_checks");
    const { error: saveError } = on
      ? await table.upsert({ user_id: userId, habit_id: habit.id, check_date: day, checked: true, source: "manual" }, { onConflict: "habit_id,check_date" })
      : await table.delete().eq("habit_id", habit.id).eq("check_date", day);
    if (saveError) {
      apply(!on);
      setError(`${habit.name} gagal tersimpan. Coba lagi.`);
    }
    setPending((current) => new Set([...current].filter((item) => item !== key)));
  }

  async function saveHabit(event: FormEvent) {
    event.preventDefault();
    if (!draft?.name.trim()) return;
    setSaving(true);
    setError(null);
    const values = { name: draft.name.trim(), color: draft.color, weekly_target: draft.weekly, monthly_target: draft.monthly, completion_mode: "manual" };
    const table = createClient().from("habits");
    const { data, error: saveError } = await (draft.id
      ? table.update(values).eq("id", draft.id)
      : table.insert({ ...values, user_id: userId, sort_order: Math.max(0, ...all.map((habit) => habit.sort_order)) + 10, is_active: true })
    ).select(HABIT_COLUMNS).single();
    setSaving(false);
    if (saveError) {
      setError(saveError.code === "23505" ? "Nama itu sudah dipakai. Cek juga di arsip." : "Habit gagal tersimpan. Coba lagi.");
      return;
    }
    const saved = data as Habit;
    setAll((current) => (draft.id ? current.map((habit) => (habit.id === saved.id ? saved : habit)) : [...current, saved]));
    setDraft(null);
  }

  async function setActive(habit: Habit, active: boolean) {
    setSaving(true);
    setError(null);
    const { error: saveError } = await createClient()
      .from("habits")
      .update({ is_active: active, archived_at: active ? null : new Date().toISOString() })
      .eq("id", habit.id);
    setSaving(false);
    if (saveError) {
      setError(active ? "Habit gagal dipulihkan. Coba lagi." : "Habit gagal diarsipkan. Coba lagi.");
      return;
    }
    setAll((current) => current.map((item) => (item.id === habit.id ? { ...item, is_active: active } : item)));
    setDraft(null);
  }

  async function move(id: string, step: -1 | 1) {
    const { list, changed } = moveItem(habits, id, step);
    if (!changed.length) return;
    const previous = all;
    setSaving(true);
    setError(null);
    setAll([...list, ...archived]);
    const table = createClient().from("habits");
    const results = await Promise.all(changed.map((habit) => table.update({ sort_order: habit.sort_order }).eq("id", habit.id)));
    setSaving(false);
    if (results.some((result) => result.error)) {
      setAll(previous);
      setError("Urutan gagal tersimpan. Coba lagi.");
    }
  }

  function openEditor(habit?: Habit) {
    setError(null);
    setDraft(habit
      ? { id: habit.id, name: habit.name, color: habit.color, weekly: habit.weekly_target ?? 1, monthly: habit.monthly_target ?? 1 }
      : { id: null, name: "", color: colorPresets[0], weekly: 3, monthly: 12 });
  }

  const editing = habits.find((habit) => habit.id === draft?.id);
  const position = editing ? habits.indexOf(editing) : -1;
  const navButton = "grid size-11 shrink-0 place-items-center rounded-lg border border-border hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40";
  const errorBox = <p role="alert" className={error ? "rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-300" : "sr-only"}>{error}</p>;

  function dayButton(habit: Habit, day: string, large = false) {
    const on = isChecked(habit, day);
    return (
      <button
        type="button"
        onClick={() => void toggle(habit, day)}
        disabled={day > today}
        aria-pressed={on}
        aria-label={`${habit.name}, ${dayLabel(day)}`}
        className={`mx-auto grid place-items-center rounded-lg border text-xs tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-foreground disabled:opacity-35 ${on ? "border-transparent" : day === today ? "border-2 border-primary" : "border-border enabled:hover:bg-muted"} ${large ? "size-11 max-w-full" : "h-6 w-full max-w-6"}`}
        style={on ? { background: habit.color, color: textColor(habit.color) } : undefined}
      >
        {on ? <Check className="size-4" aria-hidden="true" /> : large ? Number(day.slice(8)) : null}
      </button>
    );
  }

  return (
    <div className="space-y-5">
      {draft ? null : errorBox}

      <section aria-label="Centang harian" className="rounded-xl border border-border bg-card p-3 sm:p-5">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void goTo(shiftDateKey(date, -1))} disabled={loading} className={navButton} aria-label="Hari sebelumnya"><ChevronLeft className="size-4" /></button>
          <div className="min-w-0 flex-1 text-center">
            <h2 className="truncate font-semibold">{date === today ? "Hari ini" : formatDateKey(date, { weekday: "long", day: undefined, month: undefined, year: undefined })}</h2>
            <p className="text-xs text-muted-foreground">{formatDateKey(date, { weekday: undefined })} · {dayDone}/{habits.length}</p>
          </div>
          {loading ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-label="Memuat" /> : null}
          {date !== today ? <button type="button" onClick={() => void goTo(today)} className={`${sheetButton} border border-border hover:bg-muted`}>Hari ini</button> : null}
          <button type="button" onClick={() => void goTo(shiftDateKey(date, 1))} disabled={loading || date >= today} className={navButton} aria-label="Hari berikutnya"><ChevronRight className="size-4" /></button>
        </div>

        {habits.length ? (
          <ul className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {habits.map((habit) => {
              const on = isChecked(habit, date);
              const done = count(habit, weekDays);
              const target = habit.weekly_target ?? 0;
              return (
                <li key={habit.id} className={`flex items-center rounded-xl border transition-colors ${on ? "border-primary bg-primary/10" : "border-border"}`}>
                  <button type="button" aria-pressed={on} onClick={() => void toggle(habit, date)} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-xl px-3 text-left focus-visible:outline-2 focus-visible:outline-primary">
                    <span className={`grid size-8 shrink-0 place-items-center rounded-full border-2 ${on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/60"}`}>{on ? <Check className="size-5" aria-hidden="true" /> : null}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-sm font-semibold"><span className="size-2.5 shrink-0 rounded-full" style={{ background: habit.color }} /><span className="truncate">{habit.name}</span></span>
                      {target ? (
                        <span className="mt-1.5 flex items-center gap-2">
                          <span className="flex flex-1 gap-1" aria-hidden="true">{Array.from({ length: target }, (_, index) => <span key={index} className={`h-1.5 max-w-8 flex-1 rounded-full ${index < done ? "bg-primary" : "bg-muted-foreground/25"}`} />)}</span>
                          <span className="text-xs tabular-nums text-muted-foreground"><span className="sr-only">Minggu ini </span>{done}/{target}</span>
                        </span>
                      ) : null}
                    </span>
                  </button>
                  <button type="button" onClick={() => openEditor(habit)} aria-label={`Ubah ${habit.name}`} className="grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"><Pencil className="size-4" /></button>
                </li>
              );
            })}
          </ul>
        ) : <p className="py-8 text-center text-sm text-muted-foreground">Belum ada habit.</p>}

        <button type="button" onClick={() => openEditor()} className={`${sheetButton} mt-3 border border-dashed border-muted-foreground/60 hover:bg-muted`}><Plus className="size-4" aria-hidden="true" /> Habit baru</button>
      </section>

      {habits.length ? (
        <section aria-label="Bulan" className="rounded-xl border border-border bg-card p-3 sm:p-5">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => goToMonth(-1)} disabled={loading} className={navButton} aria-label="Bulan sebelumnya"><ChevronLeft className="size-4" /></button>
            <h2 className="min-w-0 flex-1 truncate text-center font-semibold sm:flex-none sm:px-2">{monthLabel}</h2>
            <button type="button" onClick={() => goToMonth(1)} disabled={loading || month >= today.slice(0, 7)} className={navButton} aria-label="Bulan berikutnya"><ChevronRight className="size-4" /></button>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${monthPercent}%` }} /></div>
            <span className="text-xs tabular-nums text-muted-foreground"><span className="sr-only">Tercapai </span>{monthDone}/{monthTarget} · {monthPercent}%</span>
          </div>

          <div className="mt-4 hidden overflow-x-auto xl:block">
            <table className="w-full table-fixed border-collapse text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th scope="col" className="sticky left-0 z-10 w-28 bg-card py-2 pr-3 text-left font-medium">Habit</th>
                  {days.map((day) => <th key={day} scope="col" className="px-0 py-2 text-center font-medium tabular-nums"><span className={day === today ? "rounded-full bg-primary px-1.5 py-1 font-semibold text-primary-foreground" : ""}>{Number(day.slice(8))}</span></th>)}
                  <th scope="col" className="w-14 py-2 pl-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {habits.map((habit) => (
                  <tr key={habit.id} className="border-t border-border/70">
                    <th scope="row" className="sticky left-0 z-10 max-w-32 bg-card py-2 pr-3 text-left font-medium"><span className="flex items-center gap-2"><span className="size-2.5 shrink-0 rounded-full" style={{ background: habit.color }} /><span className="truncate">{habit.name}</span></span></th>
                    {days.map((day) => <td key={day} className="px-px py-1.5">{dayButton(habit, day)}</td>)}
                    <td className="py-2 pl-3 text-right text-xs tabular-nums">{count(habit, days)}/{habit.monthly_target ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-3 divide-y divide-border xl:hidden">
            {habits.map((habit) => (
              <details key={habit.id} className="group">
                <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-lg text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: habit.color }} />
                  <span className="min-w-0 flex-1 truncate">{habit.name}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{count(habit, days)}/{habit.monthly_target ?? "–"}</span>
                  <ChevronDown className="size-4 text-muted-foreground group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="grid max-w-md grid-cols-7 gap-y-1 pb-3">
                  {["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((name) => <span key={name} className="py-1 text-center text-xs text-muted-foreground">{name}</span>)}
                  {days.map((day, index) => (
                    <div key={day} style={index ? undefined : { gridColumnStart: ((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7) + 1 }}>{dayButton(habit, day, true)}</div>
                  ))}
                </div>
              </details>
            ))}
          </div>
        </section>
      ) : null}

      {archived.length ? (
        <details className="group rounded-xl border border-border bg-card px-3 sm:px-5">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden"><Archive className="size-4 text-muted-foreground" aria-hidden="true" /><span className="flex-1">Arsip ({archived.length})</span><ChevronDown className="size-4 text-muted-foreground group-open:rotate-180" aria-hidden="true" /></summary>
          <ul className="divide-y divide-border pb-2">
            {archived.map((habit) => (
              <li key={habit.id} className="flex items-center gap-2 py-1 text-sm">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: habit.color }} />
                <span className="min-w-0 flex-1 truncate">{habit.name}</span>
                <button type="button" disabled={saving} onClick={() => void setActive(habit, true)} aria-label={`Pulihkan ${habit.name}`} className={`${sheetButton} hover:bg-muted`}><RotateCcw className="size-4" aria-hidden="true" /> Pulihkan</button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {draft ? (
        <Sheet title={draft.id ? "Ubah habit" : "Habit baru"} closeLabel="Tutup" onClose={() => { setDraft(null); setError(null); }}>
          <form onSubmit={saveHabit} className="space-y-4">
            <label className="block text-xs font-medium">Nama<input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} maxLength={60} required className={sheetField} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-medium">Target per minggu<input type="number" min={1} max={7} required value={draft.weekly || ""} onChange={(event) => setDraft({ ...draft, weekly: Number(event.target.value) })} className={sheetField} /></label>
              <label className="block text-xs font-medium">Target per bulan<input type="number" min={1} max={31} required value={draft.monthly || ""} onChange={(event) => setDraft({ ...draft, monthly: Number(event.target.value) })} className={sheetField} /></label>
            </div>
            <ColorPicker value={draft.color} onChange={(color) => setDraft({ ...draft, color })} />
            {errorBox}
            <button type="submit" disabled={saving} className={`${sheetButton} w-full justify-center bg-primary text-primary-foreground`}>{saving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null} Simpan</button>
          </form>
          {editing ? (
            <div className="flex flex-wrap gap-2 border-t border-border pt-4">
              <button type="button" disabled={saving || position === 0} onClick={() => void move(editing.id, -1)} className={`${sheetButton} border border-border hover:bg-muted`}><ArrowUp className="size-4" aria-hidden="true" /> Naik</button>
              <button type="button" disabled={saving || position === habits.length - 1} onClick={() => void move(editing.id, 1)} className={`${sheetButton} border border-border hover:bg-muted`}><ArrowDown className="size-4" aria-hidden="true" /> Turun</button>
              <button type="button" disabled={saving} onClick={() => void setActive(editing, false)} className={`${sheetButton} ml-auto border border-border hover:bg-muted`}><Archive className="size-4" aria-hidden="true" /> Arsipkan</button>
            </div>
          ) : null}
        </Sheet>
      ) : null}
    </div>
  );
}
