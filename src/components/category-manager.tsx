"use client";

import { Archive, ArrowDown, ArrowUp, Loader2, Pencil, Plus, RotateCcw } from "lucide-react";
import { type FormEvent, useState } from "react";
import { ColorPicker } from "@/components/color-picker";
import { classMeta } from "@/components/insight/chart-parts";
import { Sheet } from "@/components/sheet";
import { colorPresets } from "@/lib/constants";
import { sheetButton, sheetField } from "@/lib/control-styles";
import { moveItem } from "@/lib/order";
import { createClient } from "@/lib/supabase/client";
import type { Category, CategoryClassification } from "@/lib/types";

const CATEGORY_COLUMNS = "id,user_id,name,color,classification,sort_order,is_active";

type Draft = { id: string | null; name: string; color: string; classification: CategoryClassification };

export function CategoryManager({ userId, initialCategories }: { userId: string; initialCategories: Category[] }) {
  const [all, setAll] = useState(initialCategories);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const active = all.filter((category) => category.is_active);
  const archived = all.filter((category) => !category.is_active);
  const editing = all.find((category) => category.id === draft?.id);

  async function saveCategory(event: FormEvent) {
    event.preventDefault();
    if (!draft?.name.trim()) return;
    setSaving(true);
    setError(null);
    const values = { name: draft.name.trim(), color: draft.color, classification: draft.classification };
    const table = createClient().from("categories");
    const { data, error: saveError } = await (draft.id
      ? table.update(values).eq("id", draft.id)
      : table.insert({ ...values, user_id: userId, sort_order: Math.max(0, ...all.map((category) => category.sort_order)) + 10, is_active: true })
    ).select(CATEGORY_COLUMNS).single();
    setSaving(false);
    if (saveError) {
      setError(saveError.code === "23505" ? "Nama itu sudah dipakai. Cek juga di arsip." : "Kategori gagal tersimpan. Coba lagi.");
      return;
    }
    const saved = data as Category;
    setAll((current) => (draft.id ? current.map((item) => (item.id === saved.id ? saved : item)) : [...current, saved]));
    setDraft(null);
  }

  async function setActive(category: Category, isActive: boolean) {
    setSaving(true);
    setError(null);
    const { error: saveError } = await createClient().from("categories").update({ is_active: isActive }).eq("id", category.id);
    setSaving(false);
    if (saveError) {
      setError(isActive ? "Kategori gagal dipulihkan. Coba lagi." : "Kategori gagal diarsipkan. Coba lagi.");
      return;
    }
    setAll((current) => current.map((item) => (item.id === category.id ? { ...item, is_active: isActive } : item)));
    setDraft(null);
  }

  async function move(id: string, step: -1 | 1) {
    const { list, changed } = moveItem(active, id, step);
    if (!changed.length) return;
    const previous = all;
    setSaving(true);
    setError(null);
    setAll([...list, ...archived]);
    const table = createClient().from("categories");
    const results = await Promise.all(changed.map((item) => table.update({ sort_order: item.sort_order }).eq("id", item.id)));
    setSaving(false);
    if (results.some((result) => result.error)) {
      setAll(previous);
      setError("Urutan gagal tersimpan. Coba lagi.");
    }
  }

  function openEditor(category?: Category) {
    setError(null);
    setDraft(category
      ? { id: category.id, name: category.name, color: category.color, classification: category.classification }
      : { id: null, name: "", color: colorPresets[0], classification: "neutral" });
  }

  const iconButton = "grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-30";
  const errorBox = <p role="alert" className={error ? "rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-300" : "sr-only"}>{error}</p>;
  const label = (category: Category) => (
    <>
      <span className="size-3 shrink-0 rounded-full" style={{ background: category.color }} />
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{category.name}</span><span className="block text-xs text-muted-foreground">{classMeta[category.classification].label}</span></span>
    </>
  );

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">Kategori</h2>
        <button type="button" onClick={() => openEditor()} className={`${sheetButton} border border-border hover:bg-muted`}><Plus className="size-4" aria-hidden="true" /> Tambah</button>
      </div>
      {draft ? null : errorBox}

      <ul className="mt-2 divide-y divide-border">
        {active.map((category, index) => (
          <li key={category.id} className="flex items-center gap-1 py-1">
            <span className="flex min-w-0 flex-1 items-center gap-3">{label(category)}</span>
            <button type="button" disabled={saving || index === 0} onClick={() => void move(category.id, -1)} className={iconButton} aria-label={`Naikkan ${category.name}`}><ArrowUp className="size-4" /></button>
            <button type="button" disabled={saving || index === active.length - 1} onClick={() => void move(category.id, 1)} className={iconButton} aria-label={`Turunkan ${category.name}`}><ArrowDown className="size-4" /></button>
            <button type="button" onClick={() => openEditor(category)} className={iconButton} aria-label={`Ubah ${category.name}`}><Pencil className="size-4" /></button>
          </li>
        ))}
      </ul>

      {archived.length ? (
        <>
          <h3 className="mt-4 text-xs font-medium text-muted-foreground">Arsip</h3>
          <ul className="divide-y divide-border">
            {archived.map((category) => (
              <li key={category.id} className="flex items-center gap-3 py-1">
                {label(category)}
                <button type="button" disabled={saving} onClick={() => void setActive(category, true)} aria-label={`Pulihkan ${category.name}`} className={`${sheetButton} hover:bg-muted`}><RotateCcw className="size-4" aria-hidden="true" /> Pulihkan</button>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {draft ? (
        <Sheet title={draft.id ? "Ubah kategori" : "Kategori baru"} closeLabel="Tutup" onClose={() => { setDraft(null); setError(null); }}>
          <form onSubmit={saveCategory} className="space-y-4">
            <label className="block text-xs font-medium">Nama<input required maxLength={40} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} className={sheetField} /></label>
            <label className="block text-xs font-medium">
              Jenis
              <select value={draft.classification} onChange={(event) => setDraft({ ...draft, classification: event.target.value as CategoryClassification })} className={sheetField}>
                {Object.entries(classMeta).map(([value, { label: name }]) => <option key={value} value={value}>{name}</option>)}
              </select>
            </label>
            {editing && editing.classification !== draft.classification ? <p className="text-xs text-muted-foreground">Skor Insight yang lama ikut berubah.</p> : null}
            <ColorPicker value={draft.color} onChange={(color) => setDraft({ ...draft, color })} />
            {errorBox}
            <button type="submit" disabled={saving} className={`${sheetButton} w-full justify-center bg-primary text-primary-foreground`}>{saving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null} Simpan</button>
          </form>
          {editing ? <button type="button" disabled={saving} onClick={() => void setActive(editing, false)} className={`${sheetButton} border border-border hover:bg-muted`}><Archive className="size-4" aria-hidden="true" /> Arsipkan</button> : null}
        </Sheet>
      ) : null}
    </div>
  );
}
