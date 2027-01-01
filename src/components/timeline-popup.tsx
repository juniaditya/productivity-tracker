"use client";

import {
  Bath, BookOpen, Briefcase, Car, Coffee, Columns2, Dumbbell, Film, Gamepad2, House, type LucideIcon, Minus, Moon, PenLine, Plus,
  Rows2, ShoppingBag, Smartphone, SquarePen, Trash2, Tv, Undo2, Users, Utensils, X,
} from "lucide-react";
import { type Ref, useEffect, useRef, useState } from "react";
import { type CategoryIconName, categoryIcon } from "@/lib/category-icon";
import { sheetButton as button, sheetField as field } from "@/lib/control-styles";
import { formatDuration, minuteLabel, textColor } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type { Category, TimeBlock } from "@/lib/types";

/**
 * A new activity that is not saved yet. Without an `end` it takes the category's usual length.
 * `over`: it shares time with other activities. `stay`: the popup then keeps showing it once saved.
 * Minutes from 1440 on are on the next day.
 */
export type Draft = { date: string; start: number; end: number | null; from: number; to: number; over?: boolean; stay?: boolean };

type Fields = { date: string; start: string; end: string; title: string; note: string };
type Problem = string | null;
type Edge = "start" | "end";

const DURATIONS = [15, 30, 45, 60, 90, 120, 240, 360, 480];
const DEFAULT_LENGTH = 60;
const GHOST_CLICK_MS = 300;
const box = "min-h-11 rounded-xl border px-1 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-40";
const ICONS: Record<CategoryIconName, LucideIcon> = {
  phone: Smartphone, sleep: Moon, study: BookOpen, work: Briefcase, food: Utensils, sport: Dumbbell, travel: Car, video: Film,
  game: Gamepad2, fun: Tv, people: Users, shop: ShoppingBag, bath: Bath, rest: Coffee, home: House, write: PenLine,
};

/** Where a new activity ends: the chosen end, else `length` or an hour, always inside its gap. */
export function draftEnd(draft: Draft, length = DEFAULT_LENGTH) {
  return Math.min(draft.to, draft.end ?? draft.start + length);
}

/** An end time as the clock shows it; midnight is 24:00. */
export const endLabel = (minute: number) => minuteLabel(minute > 1440 ? minute - 1440 : minute);

function toMinute(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return Math.min(1425, Math.round((hours * 60 + minutes) / 15) * 15);
}

/** 00:00 as an end time means midnight at the end of the day. */
const toEndMinute = (value: string) => toMinute(value) || 1440;
const toInput = (minute: number) => minuteLabel(minute % 1440);

export function TimelinePopup({
  ref, className, sheet, draft, block, categories, habits, now, canUndo, canAlongside, revision,
  onStep, onLength, onCategory, onUndo, onClose, onDelete, onSplit, onChange, onDuplicate, onAlongside,
}: {
  ref: Ref<HTMLDivElement>;
  className: string;
  /** On a phone: categories stay in one row that scrolls sideways. */
  sheet: boolean;
  draft: Draft | null;
  block: TimeBlock | null;
  categories: Category[];
  habits: Record<string, { count: number; minutes: number }>;
  now?: number;
  canUndo: boolean;
  /** False while two activities already cover the whole of this one. */
  canAlongside: boolean;
  /** Changes when something outside the detail form moved the activity. */
  revision: number;
  onStep: (edge: Edge, delta: number) => void;
  onLength: (minutes: number | null) => void;
  onCategory: (id: string) => void;
  onUndo: () => void;
  onClose: () => void;
  onDelete: () => void;
  onSplit: () => void;
  onChange: (next: TimeBlock) => Problem;
  onDuplicate: () => Problem;
  onAlongside: () => void;
}) {
  const [detail, setDetail] = useState(false);
  const [adjusting, setAdjusting] = useState<Edge | "length" | null>(null);
  // The category it had when the popup opened comes first; choosing another one moves nothing.
  const [first] = useState(block?.category_id);
  const openedAt = useRef<number | null>(null);
  const swipeFrom = useRef<number | null>(null);
  useEffect(() => { openedAt.current = performance.now(); }, []);

  const start = block?.start_minute ?? draft?.start ?? 0;
  const end = block?.end_minute ?? (draft ? draftEnd(draft) : 0);
  const rank = (category: Category) => (category.id === first ? Infinity : habits[category.id]?.count ?? 0);
  const usable = categories
    .filter((category) => category.is_active || category.id === block?.category_id)
    .sort((a, b) => (rank(a) === rank(b) ? 0 : rank(b) - rank(a)));
  const current = categories.find((category) => category.id === block?.category_id);

  const rest = draft ? draft.to - draft.start : 0;
  const untilNow = draft && now !== undefined && now > draft.start && now < draft.to ? now - draft.start : 0;
  const special = !draft || draft.over ? null
    : rest <= 240 ? { minutes: rest, label: `Isi ${formatDuration(rest)}` }
    : untilNow ? { minutes: untilNow, label: `s.d. ${minuteLabel(now!)}` }
    : { minutes: null, label: "Biasa" };
  const length = draft ? (draft.end === null ? null : end - start) : end - start;

  function lengthButton(minutes: number | null, label: string) {
    const pressed = length === minutes;
    return (
      <button key={label} type="button" aria-pressed={pressed} onClick={() => onLength(pressed && draft ? null : minutes)} className={`${box} min-w-[52px] shrink-0 px-3 text-sm tabular-nums ${pressed ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted"}`}>{label}</button>
    );
  }

  function timeButton(part: Edge | "length", label: string, value: string, tomorrow = false) {
    const active = adjusting === part;
    return (
      <button
        type="button"
        data-part={part}
        aria-expanded={active}
        aria-label={`${label} ${value}${tomorrow ? " besok" : ""}`}
        onClick={() => setAdjusting(active ? null : part)}
        className={`min-h-11 min-w-11 shrink-0 whitespace-nowrap rounded-xl px-1.5 text-[15px] font-semibold leading-tight tabular-nums tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary min-[390px]:px-2 min-[390px]:text-[17px] ${active ? "bg-foreground text-background" : "bg-muted hover:bg-foreground/10"}`}
      >
        {value}
        {tomorrow ? <span className={`block text-xs font-semibold leading-none tracking-normal ${active ? "" : "text-emerald-700 dark:text-emerald-300"}`}>besok</span> : null}
      </button>
    );
  }

  function action(label: string, Icon: LucideIcon, onClick: () => void, tone = "hover:bg-foreground/10", disabled = false) {
    return (
      <button type="button" onClick={onClick} disabled={disabled} className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-lg text-xs font-medium focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40 [@media(max-height:620px)]:min-h-11 [@media(max-height:620px)]:gap-0.5 ${tone}`}><Icon className="size-[18px]" aria-hidden="true" />{label}</button>
    );
  }

  const name = block ? `${block.title || current?.name || "Aktivitas"} · ${formatDuration(end - start)}` : draft?.over ? `Kegiatan kedua · ${formatDuration(end - start)}` : "Aktivitas baru";

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={block ? "Ubah aktivitas" : "Aktivitas baru"}
      tabIndex={-1}
      className={`flex-col gap-1.5 overflow-y-auto overscroll-contain rounded-[22px] border border-border bg-card px-2.5 pt-2 text-foreground outline-none ${className}`}
      onClickCapture={(event) => {
        // The tap that opened the popup can land on it as a click.
        if (event.detail && openedAt.current !== null && performance.now() - openedAt.current < GHOST_CLICK_MS) event.stopPropagation();
      }}
    >
      <h2 className="sr-only">{name}</h2>
      <div
        data-grip
        className="flex shrink-0 touch-none items-center gap-1 lg:touch-auto"
        onPointerDown={(event) => { swipeFrom.current = event.clientY; }}
        onPointerMove={(event) => {
          // Only a real swipe takes the pointer, so the buttons here still get their taps.
          if (swipeFrom.current !== null && event.clientY - swipeFrom.current > 12 && !event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={(event) => { if (sheet && swipeFrom.current !== null && event.clientY - swipeFrom.current > 40) onClose(); swipeFrom.current = null; }}
        onPointerCancel={() => { swipeFrom.current = null; }}
      >
        {detail ? <span className="min-w-0 flex-1 truncate px-1.5 text-sm font-semibold">{name}</span> : (
          <div className="flex min-w-0 flex-1 items-center gap-1" aria-live="polite">
            {timeButton("start", "Mulai", minuteLabel(start))}
            <span aria-hidden="true">–</span>
            {timeButton("end", "Selesai", endLabel(end), end > 1440)}
            {timeButton("length", "Lama", formatDuration(end - start))}
          </div>
        )}
        <button type="button" onClick={onUndo} disabled={!canUndo} aria-label="Urungkan" title="Urungkan" className="grid size-11 shrink-0 place-items-center rounded-xl text-emerald-700 hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-35 dark:text-emerald-300"><Undo2 className="size-5" aria-hidden="true" /></button>
        <button type="button" onClick={onClose} aria-label="Tutup" className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"><X className="size-5" aria-hidden="true" /></button>
      </div>

      {block && detail ? (
        <BlockDetail key={revision} block={block} categoryName={current?.name ?? ""} onChange={onChange} onDuplicate={onDuplicate} onBack={() => setDetail(false)} />
      ) : (
        <>
          {adjusting === "length" ? (
            <div role="group" aria-label="Durasi" className={`-mx-2.5 flex shrink-0 gap-1.5 px-2.5 py-0.5 ${sheet ? "overflow-x-auto [scrollbar-width:none]" : "flex-wrap"}`}>
              {special ? lengthButton(special.minutes, special.label) : null}
              {DURATIONS.map((minutes) => lengthButton(minutes, formatDuration(minutes)))}
            </div>
          ) : adjusting ? (
            <div className="grid shrink-0 grid-cols-[56px_1fr_56px] items-center rounded-xl bg-muted text-center text-sm font-medium">
              <button type="button" aria-label={`${adjusting === "start" ? "Mulai" : "Selesai"} 15 menit lebih awal`} onClick={() => onStep(adjusting, -15)} className="grid h-12 place-items-center rounded-xl hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-primary"><Minus className="size-5" aria-hidden="true" /></button>
              {adjusting === "start" ? "Geser jam mulai" : "Geser jam selesai"}
              <button type="button" aria-label={`${adjusting === "start" ? "Mulai" : "Selesai"} 15 menit lebih lambat`} onClick={() => onStep(adjusting, 15)} className="grid h-12 place-items-center rounded-xl hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-primary"><Plus className="size-5" aria-hidden="true" /></button>
            </div>
          ) : null}
          {draft?.over ? <p aria-live="polite" className="-mb-1 shrink-0 px-1.5 text-sm font-medium">Sambil apa?</p> : null}
          <div role="group" aria-label="Kategori" className={`-mx-2.5 shrink-0 px-1.5 pb-1.5 pt-1 ${sheet ? "flex overflow-x-auto overscroll-x-contain [scrollbar-width:none]" : "grid grid-cols-5 gap-y-1"}`}>
            {usable.map((category) => {
              const key = categoryIcon(category.name);
              const Icon = key && ICONS[key];
              const pressed = block?.category_id === category.id;
              return (
                <button key={category.id} type="button" aria-pressed={block ? pressed : undefined} onClick={() => onCategory(category.id)} className={`group flex flex-col items-center gap-1 rounded-xl pt-1 text-xs font-medium leading-tight focus-visible:outline-2 focus-visible:outline-primary ${sheet ? "w-[67px] shrink-0" : "min-w-0 pb-1"}`}>
                  <span aria-hidden="true" className={`grid size-12 shrink-0 place-items-center rounded-full text-lg font-semibold ring-offset-2 ring-offset-card group-hover:brightness-110 ${pressed ? "ring-2 ring-foreground" : ""}`} style={{ backgroundColor: category.color, color: textColor(category.color) }}>
                    {Icon ? <Icon className="size-[22px]" /> : [...category.name.trim()][0]?.toUpperCase()}
                  </span>
                  <span className="mt-0.5 w-full truncate px-0.5 text-center">{category.name}</span>
                  {draft && !draft.over ? <span className="-mt-0.5 whitespace-nowrap font-normal tabular-nums text-muted-foreground">s.d. {endLabel(draftEnd(draft, habits[category.id]?.minutes))}</span> : null}
                </button>
              );
            })}
          </div>
        </>
      )}

      {block && !detail ? (
        <div role="group" aria-label="Tindakan" className="sticky bottom-0 -mx-2.5 mt-auto grid shrink-0 grid-cols-4 gap-1 border-t border-border bg-muted px-2 py-1">
          {action("Sambil", Columns2, onAlongside, undefined, !canAlongside)}
          {action("Pecah dua", Rows2, onSplit, undefined, end - start < 30)}
          {action("Detail", SquarePen, () => setDetail(true))}
          {action("Hapus", Trash2, onDelete, "text-rose-700 hover:bg-rose-500/10 dark:text-rose-300")}
        </div>
      ) : detail ? <div aria-hidden="true" className="h-1 shrink-0" /> : null}
    </div>
  );
}

/** Title, exact date and times, and note. Every valid change applies at once. */
function BlockDetail({ block, categoryName, onChange, onDuplicate, onBack }: {
  block: TimeBlock;
  categoryName: string;
  onChange: (next: TimeBlock) => Problem;
  onDuplicate: () => Problem;
  onBack: () => void;
}) {
  const [draft, setDraft] = useState<Fields>(() => ({
    date: block.activity_date,
    start: toInput(block.start_minute),
    end: toInput(block.end_minute),
    title: block.title ?? categoryName,
    note: block.note ?? "",
  }));
  const [problem, setProblem] = useState<Problem>(null);
  const [recent, setRecent] = useState<string[]>([]);

  const complete = Boolean(draft.date >= "2000" && draft.start && draft.end);
  const crosses = (fields: Fields) => toEndMinute(fields.end) <= toMinute(fields.start);
  const overnight = complete && crosses(draft);

  useEffect(() => {
    let cancelled = false;
    void createClient()
      .from("time_blocks")
      .select("title")
      .eq("category_id", block.category_id)
      .order("activity_date", { ascending: false })
      .limit(200)
      .then(({ data }) => {
        // Suggestions are optional: on a failed read the field simply has none.
        const titles = ((data ?? []) as Array<Pick<TimeBlock, "title">>).map((row) => row.title?.trim() ?? "");
        if (!cancelled) setRecent([...new Set(titles)].filter((title) => title && title !== categoryName).slice(0, 6));
      });
    return () => { cancelled = true; };
  }, [block.category_id, categoryName]);

  /** The draft as a block. Until the times are complete, the last valid ones stay. */
  function toBlock(next: Fields, timed: boolean): TimeBlock {
    return {
      ...block,
      ...(timed ? { activity_date: next.date, start_minute: toMinute(next.start), end_minute: toEndMinute(next.end) + (crosses(next) ? 1440 : 0) } : {}),
      title: next.title.trim() || categoryName,
      note: next.note.trim() || null,
    };
  }

  function edit(patch: Partial<Fields>) {
    const next = { ...draft, ...patch };
    setDraft(next);
    const filled = Boolean(next.date >= "2000" && next.start && next.end);
    // An end before the start is often a time still being typed, so a first night waits for the button.
    const rejected = onChange(toBlock(next, filled && (!crosses(next) || block.end_minute > 1440)));
    setProblem(filled ? rejected : "Lengkapi tanggal dan jam.");
  }

  return (
    <div className="space-y-3 px-1">
      <div>
        <label className="block text-xs font-medium">
          Judul
          <input value={draft.title} onChange={(event) => edit({ title: event.target.value })} maxLength={120} className={field} />
        </label>
        {recent.length ? (
          <div role="group" aria-label="Judul terakhir" className="mt-2 flex flex-wrap gap-2">
            {recent.map((title) => (
              <button key={title} type="button" aria-pressed={draft.title === title} onClick={() => edit({ title })} className={`min-h-11 max-w-full truncate rounded-full border px-3.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-primary sm:min-h-8 ${draft.title === title ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted"}`}>{title}</button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2 block text-xs font-medium">Tanggal<input type="date" value={draft.date} onChange={(event) => edit({ date: event.target.value })} className={field} /></label>
        <label className="block text-xs font-medium">Mulai<input type="time" step={900} value={draft.start} onChange={(event) => edit({ start: event.target.value })} onBlur={() => { if (draft.start) setDraft({ ...draft, start: toInput(toMinute(draft.start)) }); }} className={field} /></label>
        <label className="block text-xs font-medium">Selesai{overnight && block.end_minute > 1440 ? " besok" : ""}<input type="time" step={900} value={draft.end} onChange={(event) => edit({ end: event.target.value })} onBlur={() => { if (draft.end) setDraft({ ...draft, end: toInput(toEndMinute(draft.end)) }); }} className={field} /></label>
      </div>

      {overnight && block.end_minute <= 1440 ? (
        <button type="button" onClick={() => setProblem(onChange(toBlock(draft, true)))} className={`${button} w-full justify-center border border-primary hover:bg-muted`}><Moon className="size-4" aria-hidden="true" /> Lanjut sampai {toInput(toEndMinute(draft.end))} besok</button>
      ) : null}
      <p role="alert" className={problem ? "rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-300" : "sr-only"}>{problem}</p>

      <label className="block text-xs font-medium">
        Catatan
        <textarea value={draft.note} onChange={(event) => edit({ note: event.target.value })} rows={2} maxLength={500} className={`${field} h-auto resize-none py-2.5`} />
      </label>

      <div className="grid grid-cols-2 gap-1.5">
        <button type="button" onClick={() => setProblem(onDuplicate())} className={`${box} border-border text-sm hover:bg-muted`}>Gandakan</button>
        <button type="button" onClick={onBack} className={`${box} border-border text-sm hover:bg-muted`}>Kembali</button>
      </div>
    </div>
  );
}
