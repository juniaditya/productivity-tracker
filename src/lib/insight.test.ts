import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bestHours, bucketsFor, categoryTotals, compareRanges, focusFor, longestSession, monthRangeOf, previousRange,
  presetRange, streakFor, summarize, targetOn, titleTotals, typicalDay, usualHour, type InsightBlock,
} from "./insight.ts";
import { readPages } from "./supabase/read-pages.ts";

// 0 Belajar (productive), 1 Main HP (distraction), 2 Tidur (recovery)
const classes = ["productive", "distraction", "recovery"] as const;
const b = (date: string, start: number, end: number, cat = 0): InsightBlock => ({ date, start, end, cat });
const TODAY = "2026-12-25"; // Friday

test("periode mengikuti kalender", () => {
  assert.deepEqual(presetRange("week", TODAY), { start: "2026-12-21", end: "2026-12-27" });
  assert.deepEqual(presetRange("month", "2026-02-10"), { start: "2026-02-01", end: "2026-02-28" });
  assert.deepEqual(presetRange("year", TODAY), { start: "2026-01-01", end: "2026-12-31" });
});

test("periode berjalan dibandingkan dengan bagian yang sama", () => {
  assert.deepEqual(previousRange("month", presetRange("month", TODAY), TODAY), { start: "2026-11-01", end: "2026-11-25" });
  assert.deepEqual(previousRange("week", presetRange("week", TODAY), TODAY), { start: "2026-12-14", end: "2026-12-18" });
  assert.deepEqual(previousRange("month", presetRange("month", "2026-11-05"), TODAY), { start: "2026-10-01", end: "2026-10-31" });
  assert.deepEqual(previousRange("month", presetRange("month", "2026-03-30"), "2026-03-30"), { start: "2026-02-01", end: "2026-02-28" });
  assert.deepEqual(previousRange("custom", { start: "2026-10-10", end: "2026-10-24" }, TODAY), { start: "2026-09-25", end: "2026-10-09" });
});

test("skor mengabaikan istirahat dan hari kosong", () => {
  const range = { start: "2026-12-01", end: "2026-12-04" };
  const s = summarize([b("2026-12-01", 480, 780), b("2026-12-01", 800, 900, 1), b("2026-12-02", 0, 480, 2), b("2026-12-02", 480, 780)], classes, range, TODAY);
  assert.equal(s.percent, 86); // 600 / 700
  assert.equal(s.recorded, 2);
  assert.equal(s.elapsed, 4);
  assert.equal(s.average, 300);
  assert.equal(s.sparse, false);
});

test("periode kosong bukan nol persen, dan data tipis ditandai", () => {
  const range = { start: "2026-12-01", end: "2026-12-10" };
  assert.equal(summarize([], classes, range, TODAY).percent, null);
  const thin = summarize([b("2026-12-01", 480, 540)], classes, range, TODAY);
  assert.equal(thin.percent, 100);
  assert.equal(thin.sparse, true);
});

test("hari ini tidak menurunkan rata-rata, kecuali hanya hari ini", () => {
  const range = presetRange("month", TODAY);
  const full = b("2026-12-24", 480, 780);
  const now = b(TODAY, 480, 510);
  assert.equal(summarize([full, now], classes, range, TODAY).average, 300);
  assert.equal(summarize([now], classes, range, TODAY).average, 30);
});

test("pembagian batang", () => {
  assert.equal(bucketsFor("month", presetRange("month", TODAY)).length, 31);
  assert.equal(bucketsFor("year", presetRange("year", TODAY)).length, 12);
  assert.equal(bucketsFor("custom", { start: "2026-10-01", end: "2026-10-31" }).length, 31);
  const weeks = bucketsFor("custom", { start: "2026-10-01", end: "2026-11-30" });
  assert.deepEqual([weeks[0].start, weeks[0].end, weeks[1].start], ["2026-10-01", "2026-10-04", "2026-10-05"]);
  assert.equal(weeks.at(-1)?.end, "2026-11-30");
  const months = bucketsFor("custom", { start: "2026-09-10", end: TODAY });
  assert.equal(months.length, 4);
  assert.deepEqual([months[0].start, months[3].end], ["2026-09-10", TODAY]);
});

const week = (monday: string, minutes: number) => {
  const out: InsightBlock[] = [];
  const base = new Date(`${monday}T12:00:00Z`);
  for (let day = 0; minutes > 0; day += 1, minutes -= 600) {
    const date = new Date(base);
    date.setUTCDate(base.getUTCDate() + day);
    out.push(b(date.toISOString().slice(0, 10), 480, 480 + Math.min(600, minutes)));
  }
  return out;
};

test("streak: minggu kosong netral, satu meleset dilindungi", () => {
  const r = streakFor([...week("2026-11-23", 2100), /* 30 Nov kosong */ ...week("2026-12-07", 300), ...week("2026-12-14", 2100), ...week("2026-12-21", 600)], classes, TODAY);
  assert.equal(r.streak, 2);
  assert.equal(r.minutes, 600);
  assert.deepEqual(r.weeks.map((w) => w.status), ["empty", "empty", "empty", "met", "empty", "protected", "met", "running"]);
});

test("streak: meleset kedua mengulang dari nol, pelindung terisi lagi", () => {
  const r = streakFor([...week("2026-11-16", 2100), ...week("2026-11-23", 300), ...week("2026-11-30", 300), ...week("2026-12-07", 2100), ...week("2026-12-14", 300)], classes, TODAY);
  assert.deepEqual(r.weeks.map((w) => w.status).slice(3), ["protected", "missed", "met", "protected", "running"]);
  assert.equal(r.streak, 1);
});

test("streak: pelindung kembali setelah empat minggu, minggu ini ikut kalau tercapai", () => {
  const met = ["2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"].flatMap((d) => week(d, 2100));
  const r = streakFor([...week("2026-11-02", 2100), ...week("2026-11-09", 60), ...met, ...week("2026-12-14", 60), ...week("2026-12-21", 2100)], classes, TODAY);
  assert.equal(r.weeks[6].status, "protected");
  assert.equal(r.streak, 6);
});

test("target baru berlaku mulai minggunya, minggu lama tetap", () => {
  const targets = [{ effective_from: "2026-12-21", minutes: 600 }, { effective_from: "2026-12-07", minutes: 60 }];
  assert.deepEqual(["2026-12-06", "2026-12-07", "2026-12-20", "2026-12-21"].map((d) => targetOn(targets, d)), [300, 60, 60, 600]);
  const blocks = [...week("2026-11-30", 2100), ...week("2026-12-07", 420), ...week("2026-12-14", 420), ...week("2026-12-21", 2100)];
  const r = streakFor(blocks, classes, TODAY, targets);
  assert.deepEqual(r.weeks.map((w) => w.status).slice(4), ["met", "met", "met", "running"]);
  assert.equal(r.target, 4200);
  assert.equal(r.streak, 3);
});

test("jam terbaik memakai hari yang tercatat saja", () => {
  // Two recorded Mondays, one of them productive 08-10.
  const grid = bestHours([b("2026-12-14", 480, 600), b("2026-12-21", 480, 600, 1)], classes, { start: "2026-12-01", end: TODAY });
  assert.equal(grid[0][4], 0.5);
  assert.equal(grid[0][5], 0);
  assert.equal(grid[1][4], null);
});

test("hari tipikal", () => {
  const days = ["2026-12-01", "2026-12-02", "2026-12-03"];
  const blocks = [...days.map((d) => b(d, 480, 600)), b(days[0], 600, 660, 1)];
  const range = { start: "2026-12-01", end: "2026-12-05" };
  const segments = typicalDay(blocks, range, () => true)!;
  assert.deepEqual(segments, [{ start: 0, end: 480, cat: null }, { start: 480, end: 600, cat: 0 }, { start: 600, end: 1440, cat: null }]);
  assert.equal(typicalDay(blocks.slice(0, 2), range, () => true), null);
  assert.equal(typicalDay(blocks, range, (date) => date === days[0]), null);
});

test("pembanding hari tipikal", () => {
  assert.deepEqual(compareRanges("custom", { start: "2026-09-01", end: TODAY }, TODAY).map((r) => r.range), [
    { start: "2026-09-01", end: "2026-09-30" }, { start: "2026-12-01", end: TODAY }]);
  assert.deepEqual(compareRanges("month", presetRange("month", TODAY), TODAY)[0].range, { start: "2026-11-01", end: "2026-11-25" });
  // The running year ends at today, not at an empty December.
  assert.equal(compareRanges("year", presetRange("year", "2026-10-02"), "2026-10-02")[1].range.start, "2026-10-01");
});

test("sesi terlama menyambung lewat tengah malam", () => {
  assert.equal(longestSession([b("2026-12-01", 1320, 1440, 2), b("2026-12-02", 0, 360, 2), b("2026-12-02", 400, 430, 2)]), 480);
  assert.equal(longestSession([]), 0);
});

test("jam biasa dan total kategori", () => {
  const blocks = [b("2026-12-01", 780, 900), b("2026-12-02", 780, 900), b("2026-12-02", 1200, 1230)];
  assert.equal(usualHour(blocks), 780);
  assert.deepEqual([...categoryTotals([...blocks, b("2026-12-02", 0, 60, 2)])], [[0, 270], [2, 60]]);
});

test("gangguan fokus menghitung menit yang bertumpuk", () => {
  const blocks = [b("2026-12-01", 780, 900), b("2026-12-01", 840, 960, 1), b("2026-12-02", 780, 900), b("2026-12-03", 780, 840, 1)];
  assert.deepEqual(focusFor(blocks, 0, classes), { total: 240, distracted: 60 });
  assert.equal(focusFor([b("2026-12-01", 0, 60)], 0, classes).distracted, 0);
});

test("judul digabung, sisanya Lainnya", () => {
  const row = (title: string | null, minutes: number) => ({ title, start_minute: 0, end_minute: minutes });
  assert.deepEqual(titleTotals([row(" JLPT ", 60), row("jlpt", 30), row("Belajar", 15), row(null, 15)], "Belajar"), [
    { title: "JLPT", minutes: 90 }, { title: "Tanpa judul", minutes: 30 }]);
  assert.deepEqual(titleTotals([row("belajar", 60), row("", 5)], "Belajar"), []);
  const many = titleTotals(["a", "b", "c", "d", "e", "f"].map((t, i) => row(t, 60 - i)), "Belajar");
  assert.deepEqual(many.map((t) => t.title), ["a", "b", "c", "d", "Lainnya"]);
  assert.equal(many[4].minutes, 56 + 55);
});

test("bulan pada batas tahun", () => {
  assert.deepEqual(monthRangeOf("2027-01-15", -1), { start: "2026-12-01", end: "2026-12-31" });
});

test("membaca lebih dari 1.000 baris", async () => {
  const all = Array.from({ length: 2500 }, (_, i) => i);
  const rows = await readPages<number>(async (from, to) => ({ data: all.slice(from, to + 1), error: null }));
  assert.equal(rows.length, 2500);
  await assert.rejects(readPages(async () => ({ data: null, error: { message: "putus" } })), /putus/);
});
