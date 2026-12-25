import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { collectBackup, parseBackup } from "./backup.ts";

const empty = { categories: [], time_blocks: [], habits: [], habit_checks: [] };
const file = (over: object = {}) => JSON.stringify({ format: "focus-ledger-backup", version: 6, exported_at: "2026-12-25T00:00:00Z", data: empty, ...over });

test("backup: berkas yang salah ditolak dengan pesan jelas", () => {
  assert.throws(() => parseBackup("{"), /tidak bisa dibaca/);
  for (const text of ["null", "[]", "{}", file({ format: "lain" })]) assert.throws(() => parseBackup(text), /bukan backup/);
  assert.throws(() => parseBackup(file({ version: 7 })), /lebih baru/);
  assert.throws(() => parseBackup(file({ data: { ...empty, habits: undefined } })), /tidak lengkap/);
  assert.throws(() => parseBackup(file({ data: null })), /tidak lengkap/);
});

test("backup: berkas lama diterima, yang besar diberi peringatan", () => {
  const rows = Array.from({ length: 1001 }, (_, id) => ({ id }));
  assert.equal(parseBackup(file({ version: 5 })).mayBeIncomplete, false);
  assert.equal(parseBackup(file({ version: 5, data: { ...empty, time_blocks: rows } })).mayBeIncomplete, true);
  assert.equal(parseBackup(file({ data: { ...empty, time_blocks: rows } })).mayBeIncomplete, false);
  assert.deepEqual(Object.keys(parseBackup(file({ data: { ...empty, asing: [] } })).data).sort(), Object.keys(empty).sort());
});

test("backup: semua baris terbaca dengan urutan tetap", async () => {
  const unordered: string[] = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: "u" } }, error: null }) },
    from: (table: string) => {
      const all = Array.from({ length: table === "time_blocks" ? 2500 : 1 }, (_, id) => ({ id }));
      let ordered = false;
      const query = {
        select: () => query,
        order: () => { ordered = true; return query; },
        range: async (from: number, to: number) => { if (!ordered) unordered.push(table); return { data: all.slice(from, to + 1), error: null }; },
      };
      return query;
    },
  } as unknown as SupabaseClient;
  const { data } = parseBackup(await collectBackup(client));
  assert.equal(new Set(data.time_blocks.map((item) => item.id)).size, 2500);
  assert.deepEqual(unordered, []);
  assert.equal(Object.keys(data).length, 8);
});
