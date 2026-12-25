import type { SupabaseClient } from "@supabase/supabase-js";
import { readPages } from "./supabase/read-pages.ts";

const FORMAT = "focus-ledger-backup";
const VERSION = 6;
const required = ["categories", "time_blocks", "habits", "habit_checks"] as const;
/** Each table with the column that gives its rows a stable order between pages. */
const tables = {
  user_settings: "user_id",
  categories: "id",
  time_blocks: "id",
  habits: "id",
  habit_checks: "id",
  habit_rules: "id",
  daily_targets: "effective_from",
  milestone_unlocks: "id",
} as const;

export type BackupData = Record<string, Array<Record<string, unknown>>>;
export type RestoreResult = Record<"days_added" | "days_skipped" | "blocks_added" | "categories_added" | "habits_added" | "checks_added" | "others_added", number>;

export async function collectBackup(supabase: SupabaseClient) {
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth.user) throw new Error("Sesi berakhir. Masuk lagi.");
  const entries = await Promise.all(Object.entries(tables).map(async ([table, key]) => [
    table,
    await readPages<Record<string, unknown>>((from, to) => supabase.from(table).select("*").order(key).range(from, to)),
  ] as const));
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    mode: "manual-only",
    exported_at: new Date().toISOString(),
    user: { id: auth.user.id, email: auth.user.email ?? null },
    data: Object.fromEntries(entries),
  });
}

/** Throws a message meant for the user when the file cannot be restored. */
export function parseBackup(text: string): { data: BackupData; exportedAt: string | null; mayBeIncomplete: boolean } {
  let file: { format?: unknown; version?: unknown; exported_at?: unknown; data?: BackupData } | null;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error("Berkas ini tidak bisa dibaca.");
  }
  if (file?.format !== FORMAT || typeof file.version !== "number") throw new Error("Ini bukan backup Focus Ledger.");
  if (file.version > VERSION) throw new Error("Backup ini dari versi aplikasi yang lebih baru.");
  const data = file.data;
  if (!data || required.some((table) => !Array.isArray(data[table]))) throw new Error("Isi backup ini tidak lengkap.");
  return {
    data: Object.fromEntries(Object.keys(tables).filter((table) => table in data).map((table) => [table, data[table]])),
    exportedAt: typeof file.exported_at === "string" && !Number.isNaN(Date.parse(file.exported_at)) ? file.exported_at : null,
    // Before version 6, tables over 1,000 rows were read without a fixed order and could miss rows.
    mayBeIncomplete: file.version < 6 && required.some((table) => data[table].length > 1000),
  };
}
