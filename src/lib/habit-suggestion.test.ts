import assert from "node:assert/strict";
import { test } from "node:test";
import { formatDuration } from "./format.ts";
import { minutesByDay, suggestedMinutes } from "./habit-suggestion.ts";

const row = (activity_date: string, start_minute: number, end_minute: number, category_id = "olahraga") => ({ activity_date, start_minute, end_minute, category_id });
const rule = { habit_id: "gym", category_id: "olahraga", threshold_minutes: 30 };

test("saran habit: durasi dijumlah per tanggal dan kategori", () => {
  const minutes = minutesByDay([row("2026-12-25", 360, 375), row("2026-12-25", 1080, 1095), row("2026-12-24", 360, 375), row("2026-12-24", 400, 700, "kerja")]);
  assert.equal(suggestedMinutes(rule, "2026-12-25", minutes), 30);
  assert.equal(suggestedMinutes(rule, "2026-12-24", minutes), null);
  assert.equal(suggestedMinutes(rule, "2026-12-23", minutes), null);
  assert.equal(suggestedMinutes(undefined, "2026-12-25", minutes), null);
});

test("durasi ditulis jam dan menit", () => {
  assert.deepEqual([15, 60, 75, 600].map(formatDuration), ["15m", "1j", "1j 15m", "10j"]);
});
