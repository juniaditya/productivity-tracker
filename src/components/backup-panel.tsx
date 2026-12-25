"use client";

import { Check, Download, Loader2, Upload } from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";
import { Sheet } from "@/components/sheet";
import { type BackupData, type RestoreResult, collectBackup, parseBackup } from "@/lib/backup";
import { sheetButton } from "@/lib/control-styles";
import { createClient } from "@/lib/supabase/client";

type Preview = { data: BackupData; exportedAt: string | null; mayBeIncomplete: boolean; result: RestoreResult; done: boolean };

const number = new Intl.NumberFormat("id-ID");
const outline = `${sheetButton} border border-border hover:bg-muted`;

async function restore(data: BackupData, dryRun: boolean) {
  const { data: result, error } = await createClient().rpc("restore_backup", { p_data: data, p_dry_run: dryRun });
  // Without a code the request never got an answer, so the outcome is unknown.
  if (error && !error.code) throw new Error(dryRun ? "Koneksi bermasalah. Coba lagi." : "Koneksi terputus. Pilih berkas yang sama lagi untuk melihat apa yang masih kurang.");
  if (error) throw new Error("Backup ini tidak bisa dipulihkan. Tidak ada data yang berubah.");
  return result as RestoreResult;
}

async function download() {
  const url = URL.createObjectURL(new Blob([await collectBackup(createClient())], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `focus-ledger-backup-${new Date().toISOString().slice(0, 19).replaceAll(":", "")}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function BackupPanel() {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"download" | "read" | "restore" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);

  async function run(kind: NonNullable<typeof busy>, work: () => Promise<void>, fallback: string) {
    setBusy(kind);
    setError(null);
    try {
      await work();
    } catch (problem) {
      setError(problem instanceof Error && kind !== "download" ? problem.message : fallback);
    }
    setBusy(null);
  }

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // So the same file can be chosen again.
    if (!file) return;
    void run("read", async () => {
      const backup = parseBackup(await file.text());
      setPreview({ ...backup, result: await restore(backup.data, true), done: false });
    }, "Berkas ini tidak bisa dibaca.");
  }

  function confirm(current: Preview) {
    void run("restore", async () => {
      await download().catch(() => { throw new Error("Backup data sekarang gagal diunduh, jadi belum ada yang dipulihkan. Coba lagi."); });
      setPreview({ ...current, result: await restore(current.data, false), done: true });
    }, "Backup gagal dipulihkan. Coba lagi.");
  }

  function close() {
    // Other parts of the page still hold the lists from before the restore.
    if (preview?.done) window.location.reload();
    setPreview(null);
    setError(null);
  }

  const result = preview?.result;
  const rows = result ? [
    ["Hari di Timeline", result.days_added],
    ["Aktivitas", result.blocks_added],
    ["Centang habit", result.checks_added],
    ["Habit", result.habits_added],
    ["Kategori", result.categories_added],
    ["Target, saran, dan lencana", result.others_added],
  ].filter(([, count]) => Number(count) > 0) as Array<[string, number]> : [];
  const alert = <p role="alert" className={error ? "rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-300" : "sr-only"}>{error}</p>;
  const spinner = <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Backup</h2>
        <div className="flex gap-2">
          <button type="button" disabled={busy !== null} onClick={() => void run("download", download, "Backup gagal diunduh. Coba lagi.")} className={outline}>{busy === "download" ? spinner : <Download className="size-4" aria-hidden="true" />} Unduh</button>
          <button type="button" disabled={busy !== null} onClick={() => input.current?.click()} className={outline}>{busy === "read" ? spinner : <Upload className="size-4" aria-hidden="true" />} Pulihkan</button>
        </div>
      </div>
      <input ref={input} type="file" accept=".json,application/json" aria-label="Berkas backup" onChange={choose} hidden />
      {preview ? null : alert}

      {preview ? (
        <Sheet title={preview.done ? "Backup dipulihkan" : "Pulihkan backup"} closeLabel="Tutup" onClose={close}>
          {preview.exportedAt ? <p className="text-sm text-muted-foreground">Backup {new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeStyle: "short" }).format(new Date(preview.exportedAt))}</p> : null}
          {rows.length ? (
            <div role="status">
              <p className="flex items-center gap-2 text-sm font-medium">{preview.done ? <Check className="size-4 text-emerald-700 dark:text-emerald-300" aria-hidden="true" /> : null}{preview.done ? "Sudah ditambahkan" : "Akan ditambahkan"}</p>
              <dl className="mt-2 divide-y divide-border rounded-lg border border-border text-sm">
                {rows.map(([label, count]) => <div key={label} className="flex justify-between gap-4 px-3 py-2.5"><dt>{label}</dt><dd className="font-semibold tabular-nums">{number.format(count)}</dd></div>)}
              </dl>
            </div>
          ) : <p role="status" className="text-sm font-medium">Tidak ada yang perlu dipulihkan.</p>}
          {result?.days_skipped ? <p className="text-sm text-muted-foreground">{number.format(result.days_skipped)} hari yang sudah berisi tidak diubah.</p> : null}
          {preview.mayBeIncomplete ? <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">Backup versi lama ini mungkin tidak memuat semua catatan.</p> : null}
          {alert}
          {rows.length && !preview.done ? (
            <button type="button" disabled={busy !== null} onClick={() => confirm(preview)} className={`${sheetButton} w-full justify-center bg-primary text-primary-foreground`}>{busy === "restore" ? spinner : <Upload className="size-4" aria-hidden="true" />} Backup data sekarang, lalu pulihkan</button>
          ) : null}
        </Sheet>
      ) : null}
    </div>
  );
}
