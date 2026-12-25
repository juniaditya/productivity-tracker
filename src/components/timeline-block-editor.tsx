"use client";

import { Check, Copy, Moon, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Sheet } from "@/components/sheet";
import { sheetButton as button, sheetField as field } from "@/lib/control-styles";
import { minuteLabel } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type { Category, TimeBlock } from "@/lib/types";

type Draft = { date: string; start: string; end: string; category: string; title: string; note: string };
type Problem = string | null;

function toMinute(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return Math.min(1425, Math.round((hours * 60 + minutes) / 15) * 15);
}

/** 00:00 as an end time means midnight at the end of the day. */
const toEndMinute = (value: string) => toMinute(value) || 1440;
const toInput = (minute: number) => minuteLabel(minute % 1440);

export function TimelineBlockEditor({ block, categories, onChange, onContinue, onDuplicate, onDelete, onClose }: {
  block: TimeBlock;
  categories: Category[];
  onChange: (next: TimeBlock) => Problem;
  onContinue: (next: TimeBlock, endMinute: number) => Problem;
  onDuplicate: () => Problem;
  onDelete: () => void;
  onClose: () => void;
}) {
  const nameOf = (id: string) => categories.find((category) => category.id === id)?.name ?? "";
  const [draft, setDraft] = useState<Draft>(() => ({
    date: block.activity_date,
    start: toInput(block.start_minute),
    end: toInput(block.end_minute),
    category: block.category_id,
    title: block.title ?? nameOf(block.category_id),
    note: block.note ?? "",
  }));
  const [problem, setProblem] = useState<Problem>(null);
  const [recent, setRecent] = useState<string[]>([]);

  const complete = Boolean(draft.date >= "2000" && draft.start && draft.end);
  const overnight = complete && toEndMinute(draft.end) <= toMinute(draft.start);
  const categoryName = nameOf(draft.category);

  useEffect(() => {
    let cancelled = false;
    void createClient()
      .from("time_blocks")
      .select("title")
      .eq("category_id", draft.category)
      .order("activity_date", { ascending: false })
      .limit(200)
      .then(({ data }) => {
        // Suggestions are optional: on a failed read the field simply has none.
        const titles = ((data ?? []) as Array<Pick<TimeBlock, "title">>).map((row) => row.title?.trim() ?? "");
        if (!cancelled) setRecent([...new Set(titles)].filter((title) => title && title !== categoryName).slice(0, 6));
      });
    return () => { cancelled = true; };
  }, [draft.category, categoryName]);

  /** The draft as a block. Until the times are complete, the last valid ones stay. */
  function toBlock(next: Draft, timed: boolean): TimeBlock {
    return {
      ...block,
      ...(timed ? { activity_date: next.date, start_minute: toMinute(next.start), end_minute: toEndMinute(next.end) } : {}),
      category_id: next.category,
      title: next.title.trim() || nameOf(next.category),
      note: next.note.trim() || null,
    };
  }

  function edit(patch: Partial<Draft>) {
    const next = { ...draft, ...patch };
    // A title that only repeats the category follows the category.
    if (patch.category && (!next.title.trim() || next.title === categoryName)) next.title = nameOf(patch.category);
    setDraft(next);
    const filled = Boolean(next.date >= "2000" && next.start && next.end);
    const rejected = onChange(toBlock(next, filled && toEndMinute(next.end) > toMinute(next.start)));
    setProblem(filled ? rejected : "Lengkapi tanggal dan jam.");
  }

  return (
    <Sheet title="Aktivitas" closeLabel={<><Check className="size-4" aria-hidden="true" /> Selesai</>} onClose={onClose}>
      <label className="block text-xs font-medium">
        Kategori
        <select value={draft.category} onChange={(event) => edit({ category: event.target.value })} className={field}>
          {categories.filter((category) => category.is_active || category.id === block.category_id).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select>
      </label>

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

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label className="col-span-2 block text-xs font-medium sm:col-span-1">Tanggal<input type="date" value={draft.date} onChange={(event) => edit({ date: event.target.value })} className={field} /></label>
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

      <div className="flex gap-2 border-t border-border pt-4">
        <button type="button" onClick={onDelete} className={`${button} border border-rose-500/30 text-rose-700 hover:bg-rose-500/10 dark:text-rose-300`}><Trash2 className="size-4" aria-hidden="true" /> Hapus</button>
        <button type="button" onClick={() => setProblem(onDuplicate())} className={`${button} border border-border hover:bg-muted`}><Copy className="size-4" aria-hidden="true" /> Gandakan</button>
      </div>
    </Sheet>
  );
}
