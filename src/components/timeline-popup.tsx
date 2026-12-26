"use client";

import { Columns2, type LucideIcon, Minus, Moon, Plus, Rows2, SquarePen, Trash2, Undo2, X } from "lucide-react";
import { type ReactNode, type Ref, useEffect, useRef, useState } from "react";
import { sheetButton as button, sheetField as field } from "@/lib/control-styles";
import { formatDuration, minuteLabel } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type { Category, TimeBlock } from "@/lib/types";

/**
 * A new activity that is not saved yet. Without an `end` it takes the category's usual length.
 * `over`: it shares time with other activities. `stay`: the popup then keeps showing it once saved.
 */
export type Draft = { date: string; start: number; end: number | null; from: number; to: number; over?: boolean; stay?: boolean };

type Fields = { date: string; start: string; end: string; title: string; note: string };
type Problem = string | null;
type Edge = "start" | "end";

const DURATIONS = [15, 30, 45, 60, 90, 120];
const FAVOURITES = 5;
const DEFAULT_LENGTH = 60;
const GHOST_CLICK_MS = 300;
const box = "min-h-11 rounded-xl border px-1 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-40 lg:min-h-10";

/** Where a new activity ends: the chosen end, else `length` or an hour, always inside its gap. */
export function draftEnd(draft: Draft, length = DEFAULT_LENGTH) {
  return Math.min(draft.to, draft.end ?? draft.start + length);
}

function toMinute(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return Math.min(1425, Math.round((hours * 60 + minutes) / 15) * 15);
}

/** 00:00 as an end time means midnight at the end of the day. */
const toEndMinute = (value: string) => toMinute(value) || 1440;
const toInput = (minute: number) => minuteLabel(minute % 1440);
const shortDuration = (minutes: number) => (minutes === 90 ? "1,5j" : formatDuration(minutes));

export function TimelinePopup({
  ref, className, draft, block, categories, habits, now, canUndo, canAlongside, revision,
  onStep, onLength, onCategory, onUndo, onClose, onDelete, onSplit, onChange, onContinue, onDuplicate, onAlongside,
}: {
  ref: Ref<HTMLDivElement>;
  className: string;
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
  onContinue: (next: TimeBlock, endMinute: number) => Problem;
  onDuplicate: () => Problem;
  onAlongside: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [detail, setDetail] = useState(false);
  const openedAt = useRef<number | null>(null);
  const swipeFrom = useRef<number | null>(null);
  useEffect(() => { openedAt.current = performance.now(); }, []);

  const start = block?.start_minute ?? draft?.start ?? 0;
  const end = block?.end_minute ?? (draft ? draftEnd(draft) : 0);
  const usable = categories.filter((category) => category.is_active || category.id === block?.category_id);
  // The most used ones, shown in the user's own order so each keeps its place.
  // The category in use always counts as one of them.
  const rank = (category: Category) => (category.id === block?.category_id ? Infinity : habits[category.id]?.count ?? 0);
  const top = [...usable].sort((a, b) => (rank(a) === rank(b) ? 0 : rank(b) - rank(a))).slice(0, FAVOURITES);
  const all = expanded || usable.length <= FAVOURITES + 1;
  const shown = all ? usable : usable.filter((category) => top.includes(category));
  const current = categories.find((category) => category.id === block?.category_id);

  const rest = draft ? draft.to - draft.start : 0;
  const untilNow = draft && now !== undefined && now > draft.start && now < draft.to ? now - draft.start : 0;
  const special = !draft || draft.over ? null
    : draft.to < 1440 && rest <= 240 ? { minutes: rest, label: `Isi ${formatDuration(rest)}` }
    : untilNow ? { minutes: untilNow, label: `s.d. ${minuteLabel(now!)}` }
    : { minutes: null, label: "Biasa" };
  const length = draft ? (draft.end === null ? null : end - start) : end - start;

  function lengthButton(minutes: number | null, label: string, wide = false) {
    const pressed = length === minutes;
    return (
      <button key={label} type="button" aria-pressed={pressed} aria-label={minutes === 90 ? "1j 30m" : undefined} onClick={() => onLength(pressed && draft ? null : minutes)} className={`${box} text-[13px] tabular-nums ${wide ? "flex-[1.7]" : "flex-1"} ${pressed ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted"}`}>{label}</button>
    );
  }

  function stepper(edge: Edge, label: string, value: string) {
    const step = (delta: number, name: string, icon: ReactNode) => (
      <button type="button" aria-label={`${label} 15 menit lebih ${name}`} onClick={() => onStep(edge, delta)} className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-primary">{icon}</button>
    );
    return (
      <div className="flex items-center justify-between rounded-xl bg-muted">
        {step(-15, "awal", <Minus className="size-4" aria-hidden="true" />)}
        <div className="text-center leading-tight" aria-live="polite">
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="font-semibold tabular-nums">{value}</div>
        </div>
        {step(15, "lambat", <Plus className="size-4" aria-hidden="true" />)}
      </div>
    );
  }

  function action(label: string, Icon: LucideIcon, onClick: () => void, tone = "hover:bg-foreground/10", disabled = false) {
    return (
      <button type="button" onClick={onClick} disabled={disabled} className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-lg text-xs font-medium focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40 [@media(max-height:620px)]:min-h-11 [@media(max-height:620px)]:gap-0.5 ${tone}`}><Icon className="size-[18px]" aria-hidden="true" />{label}</button>
    );
  }

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={block ? "Ubah aktivitas" : "Aktivitas baru"}
      tabIndex={-1}
      className={`flex-col gap-2.5 overflow-y-auto overscroll-contain border border-border bg-card px-3 text-foreground outline-none [@media(max-height:620px)]:gap-1.5 ${className}`}
      onClickCapture={(event) => {
        // The tap that opened the popup can land on it as a click.
        if (event.detail && openedAt.current !== null && performance.now() - openedAt.current < GHOST_CLICK_MS) event.stopPropagation();
      }}
    >
      <div
        className="touch-none lg:touch-auto"
        onPointerDown={(event) => { swipeFrom.current = event.target instanceof Element && event.target.closest("button") ? null : event.clientY; if (swipeFrom.current !== null) event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerUp={(event) => { if (swipeFrom.current !== null && event.clientY - swipeFrom.current > 40) onClose(); swipeFrom.current = null; }}
      >
        <div aria-hidden="true" className="mx-auto mt-2 h-1 w-10 rounded-full bg-border md:hidden" />
        <div className="flex items-center gap-1 md:pt-2">
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{block ? `${block.title || current?.name || "Aktivitas"} · ${formatDuration(end - start)}` : draft?.over ? `Kegiatan kedua · ${formatDuration(end - start)}` : "Aktivitas baru"}</h2>
          <button type="button" onClick={onUndo} disabled={!canUndo} className={`${button} text-emerald-700 hover:bg-muted dark:text-emerald-300`}><Undo2 className="size-4" aria-hidden="true" /> Urungkan</button>
          <button type="button" onClick={onClose} aria-label="Tutup" className="grid size-11 place-items-center rounded-lg hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"><X className="size-5" aria-hidden="true" /></button>
        </div>
      </div>

      {block && detail ? (
        <BlockDetail key={revision} block={block} categoryName={current?.name ?? ""} onChange={onChange} onContinue={onContinue} onDuplicate={onDuplicate} onBack={() => setDetail(false)} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            {stepper("start", "Mulai", minuteLabel(start))}
            {stepper("end", "Selesai", draft && draft.end === null ? "Biasa" : minuteLabel(end))}
          </div>
          <div role="group" aria-label="Durasi" className="flex gap-1.5">
            {special ? lengthButton(special.minutes, special.label, true) : null}
            {DURATIONS.map((minutes) => lengthButton(minutes, shortDuration(minutes)))}
          </div>
          <p aria-live="polite" className="-mb-1 px-0.5 text-xs text-muted-foreground [@media(max-height:620px)]:sr-only">{block ? "Ganti kategori" : draft?.over ? "Sambil apa?" : "Pilih kategori"}</p>
          <div role="group" aria-label="Kategori" className="grid grid-cols-3 gap-1.5">
            {shown.map((category) => (
              <button key={category.id} type="button" aria-pressed={block ? block.category_id === category.id : undefined} onClick={() => onCategory(category.id)} className={`${box} min-h-[52px] text-sm leading-tight lg:min-h-12 ${block?.category_id === category.id ? "border-foreground ring-1 ring-foreground" : "border-border hover:bg-muted"}`}>
                <span className="flex items-center justify-center gap-1.5"><span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: category.color }} /><span className="truncate">{category.name}</span></span>
                {draft && !draft.over ? <span className="block text-xs font-normal text-muted-foreground">{formatDuration(draftEnd(draft, habits[category.id]?.minutes) - draft.start)}</span> : null}
              </button>
            ))}
            {usable.length > FAVOURITES + 1 ? <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)} className={`${box} min-h-[52px] border-border text-sm hover:bg-muted lg:min-h-12`}>{expanded ? "Ringkas" : "Lainnya…"}</button> : null}
          </div>
        </>
      )}

      {block && !detail ? (
        <div role="group" aria-label="Tindakan" className="sticky bottom-0 -mx-3 mt-auto grid shrink-0 grid-cols-4 gap-1 border-t border-border bg-muted px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]">
          {action("Sambil", Columns2, onAlongside, undefined, !canAlongside)}
          {action("Pecah dua", Rows2, onSplit, undefined, end - start < 30)}
          {action("Detail", SquarePen, () => setDetail(true))}
          {action("Hapus", Trash2, onDelete, "text-rose-700 hover:bg-rose-500/10 dark:text-rose-300")}
        </div>
      ) : <div aria-hidden="true" className="-mt-2 h-[max(0.75rem,env(safe-area-inset-bottom))] shrink-0" />}
    </div>
  );
}

/** Title, exact date and times, and note. Every valid change applies at once. */
function BlockDetail({ block, categoryName, onChange, onContinue, onDuplicate, onBack }: {
  block: TimeBlock;
  categoryName: string;
  onChange: (next: TimeBlock) => Problem;
  onContinue: (next: TimeBlock, endMinute: number) => Problem;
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
  const overnight = complete && toEndMinute(draft.end) <= toMinute(draft.start);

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
      ...(timed ? { activity_date: next.date, start_minute: toMinute(next.start), end_minute: toEndMinute(next.end) } : {}),
      title: next.title.trim() || categoryName,
      note: next.note.trim() || null,
    };
  }

  function edit(patch: Partial<Fields>) {
    const next = { ...draft, ...patch };
    setDraft(next);
    const filled = Boolean(next.date >= "2000" && next.start && next.end);
    const rejected = onChange(toBlock(next, filled && toEndMinute(next.end) > toMinute(next.start)));
    setProblem(filled ? rejected : "Lengkapi tanggal dan jam.");
  }

  return (
    <div className="space-y-3">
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
        <label className="block text-xs font-medium">Selesai<input type="time" step={900} value={draft.end} onChange={(event) => edit({ end: event.target.value })} onBlur={() => { if (draft.end) setDraft({ ...draft, end: toInput(toEndMinute(draft.end)) }); }} className={field} /></label>
      </div>

      {overnight ? (
        <button type="button" onClick={() => setProblem(onContinue(toBlock(draft, true), toEndMinute(draft.end)))} className={`${button} w-full justify-center border border-primary hover:bg-muted`}><Moon className="size-4" aria-hidden="true" /> Lanjut sampai {toInput(toEndMinute(draft.end))} besok</button>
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
