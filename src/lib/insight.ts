import { monthRange, shiftDateKey, weekRange } from "./date.ts";
import type { CategoryClassification, DailyTarget } from "./types.ts";

/** Applies before the first target the user sets. */
export const DEFAULT_DAILY_TARGET = 300;

/** `cat` is the position of the category in the list the page receives. */
export type InsightBlock = { date: string; start: number; end: number; cat: number };
export type Range = { start: string; end: string };
export type Period = "week" | "month" | "year" | "custom";
export type Bucket = Range & { label: string };
export type WeekStatus = "met" | "protected" | "missed" | "empty" | "running";
type Classes = readonly CategoryClassification[];

export const classOrder = ["productive", "recovery", "leisure", "distraction", "neutral"] as const;

const DAY_MS = 86_400_000;
const dayNumber = (date: string) => Date.parse(`${date}T12:00:00Z`) / DAY_MS;
const earlier = (a: string, b: string) => (a < b ? a : b);
const minutesOf = (blocks: InsightBlock[]) => blocks.reduce((sum, block) => sum + block.end - block.start, 0);
const format = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", ...options }).format(new Date(`${date}T12:00:00Z`));

export const dayCount = (range: Range) => Math.max(0, Math.round(dayNumber(range.end) - dayNumber(range.start)) + 1);
export const inRange = (blocks: InsightBlock[], range: Range) =>
  blocks.filter((block) => block.date >= range.start && block.date <= range.end);
/** Monday is 0. */
export const weekday = (date: string) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;

export function monthRangeOf(date: string, shift = 0): Range {
  const [year, month] = date.split("-").map(Number);
  return monthRange(year, month - 1 + shift);
}

export function presetRange(period: Exclude<Period, "custom">, anchor: string): Range {
  if (period === "week") return weekRange(anchor);
  if (period === "month") return monthRangeOf(anchor);
  return { start: `${anchor.slice(0, 4)}-01-01`, end: `${anchor.slice(0, 4)}-12-31` };
}

/** A running period is compared with the same elapsed part of the one before it. */
export function previousRange(period: Period, range: Range, today: string): Range {
  if (period === "custom") {
    return { start: shiftDateKey(range.start, -dayCount(range)), end: shiftDateKey(range.start, -1) };
  }
  const previous = presetRange(period, shiftDateKey(range.start, -1));
  if (range.end <= today) return previous;
  const elapsed = dayCount({ start: range.start, end: today });
  return { start: previous.start, end: earlier(previous.end, shiftDateKey(previous.start, elapsed - 1)) };
}

export function classTotals(blocks: InsightBlock[], classes: Classes) {
  const totals = { productive: 0, recovery: 0, leisure: 0, distraction: 0, neutral: 0 };
  for (const block of blocks) totals[classes[block.cat]] += block.end - block.start;
  return totals;
}

/** The daily target in force on a date. */
export function targetOn(targets: readonly DailyTarget[], date: string) {
  let latest: DailyTarget | null = null;
  for (const target of targets) {
    if (target.effective_from <= date && (!latest || target.effective_from > latest.effective_from)) latest = target;
  }
  return latest?.minutes ?? DEFAULT_DAILY_TARGET;
}

export const recordedDays = (blocks: InsightBlock[]) => new Set(blocks.map((block) => block.date)).size;

export function summarize(blocks: InsightBlock[], classes: Classes, range: Range, today: string) {
  const inside = inRange(blocks, range);
  const totals = classTotals(inside, classes);
  const awake = totals.productive + totals.leisure + totals.distraction + totals.neutral;
  const recorded = recordedDays(inside);
  const elapsed = dayCount({ start: range.start, end: earlier(range.end, today) });

  // Today is still running, so it only counts toward the average when it is all there is.
  const finished = inside.filter((block) => block.date !== today);
  const basis = finished.length ? finished : inside;
  const average = basis.length ? classTotals(basis, classes).productive / recordedDays(basis) : 0;

  return {
    percent: awake ? Math.round((totals.productive / awake) * 100) : null,
    average,
    recorded,
    elapsed,
    sparse: recorded > 0 && recorded < elapsed / 2,
  };
}

export function bucketsFor(period: Period, range: Range): Bucket[] {
  const days = dayCount(range);
  const unit = period === "year" ? "month" : period !== "custom" || days <= 31 ? "day" : days <= 92 ? "week" : "month";
  const buckets: Bucket[] = [];
  for (let start = range.start; start <= range.end; ) {
    const natural = unit === "day" ? start : unit === "week" ? weekRange(start).end : monthRangeOf(start).end;
    const end = earlier(natural, range.end);
    const label =
      unit === "month" ? format(start, { month: "short" })
        : unit === "week" ? `${Number(start.slice(8))}/${Number(start.slice(5, 7))}`
          : period === "week" ? format(start, { weekday: "short" })
            : String(Number(start.slice(8)));
    buckets.push({ start, end, label });
    start = shiftDateKey(end, 1);
  }
  return buckets;
}

export function categoryTotals(blocks: InsightBlock[]) {
  const totals = new Map<number, number>();
  for (const block of blocks) totals.set(block.cat, (totals.get(block.cat) ?? 0) + block.end - block.start);
  return new Map([...totals].sort((a, b) => b[1] - a[1]));
}

export function productiveByDay(blocks: InsightBlock[], classes: Classes) {
  const days = new Map<string, number>();
  for (const block of blocks) {
    const minutes = classes[block.cat] === "productive" ? block.end - block.start : 0;
    days.set(block.date, (days.get(block.date) ?? 0) + minutes);
  }
  return days;
}

/** 7 weekdays × 12 two-hour cells: share of that time spent productively, null without records. */
export function bestHours(blocks: InsightBlock[], classes: Classes, range: Range) {
  const inside = inRange(blocks, range);
  const recorded = Array.from({ length: 7 }, () => new Set<string>());
  const slots = Array.from({ length: 7 }, () => Array.from({ length: 12 }, () => new Set<string>()));
  for (const block of inside) {
    const day = weekday(block.date);
    recorded[day].add(block.date);
    if (classes[block.cat] !== "productive") continue;
    // A set of quarter hours, so overlapping productive work cannot exceed the clock.
    for (let minute = block.start; minute < block.end; minute += 15) slots[day][Math.floor(minute / 120)].add(`${block.date}:${minute}`);
  }
  return slots.map((row, day) => row.map((set) => (recorded[day].size ? (set.size * 15) / 120 / recorded[day].size : null)));
}

export type Segment = { start: number; end: number; cat: number | null };

/** The most frequent category per half hour. Null when fewer than three days were recorded. */
export function typicalDay(blocks: InsightBlock[], range: Range, include: (date: string) => boolean): Segment[] | null {
  const inside = inRange(blocks, range).filter((block) => include(block.date));
  const days = recordedDays(inside);
  if (days < 3) return null;

  const seen = Array.from({ length: 48 }, () => new Map<number, Set<string>>());
  const filled = Array.from({ length: 48 }, () => new Set<string>());
  for (const block of inside) {
    for (let slot = Math.floor(block.start / 30); slot * 30 < block.end; slot += 1) {
      const dates = seen[slot].get(block.cat) ?? new Set<string>();
      dates.add(block.date);
      seen[slot].set(block.cat, dates);
      filled[slot].add(block.date);
    }
  }

  const segments: Segment[] = [];
  seen.forEach((categories, slot) => {
    const [cat, dates] = [...categories].sort((a, b) => b[1].size - a[1].size || a[0] - b[0])[0] ?? [null, null];
    const empty = days - filled[slot].size;
    const winner = dates && dates.size >= empty ? cat : null;
    const last = segments.at(-1);
    if (last && last.cat === winner) last.end += 30;
    else segments.push({ start: slot * 30, end: slot * 30 + 30, cat: winner });
  });
  return segments;
}

export function compareRanges(period: Period, range: Range, today: string): Array<{ label: string; range: Range }> {
  const end = earlier(range.end, today);
  const first = monthRangeOf(range.start);
  if (first.end >= end) {
    return [
      { label: "Sebelumnya", range: previousRange(period, range, today) },
      { label: "Sekarang", range: { start: range.start, end } },
    ];
  }
  const last = monthRangeOf(end);
  const options: Intl.DateTimeFormatOptions =
    range.start.slice(0, 4) === end.slice(0, 4) ? { month: "short" } : { month: "short", year: "2-digit" };
  return [
    { label: format(range.start, options), range: { start: range.start, end: first.end } },
    { label: format(end, options), range: { start: last.start, end } },
  ];
}

/** Blocks must belong to one category. Touching blocks join, also across midnight. */
export function longestSession(blocks: InsightBlock[]) {
  const spans = blocks
    .map((block) => ({ start: dayNumber(block.date) * 1440 + block.start, end: dayNumber(block.date) * 1440 + block.end }))
    .sort((a, b) => a.start - b.start);
  let longest = 0;
  let start = 0;
  let end = -1;
  for (const span of spans) {
    if (span.start > end) start = span.start;
    end = span.start > end ? span.end : Math.max(end, span.end);
    longest = Math.max(longest, end - start);
  }
  return Math.round(longest);
}

/** Start minute of the two-hour window that holds the most time. */
export function usualHour(blocks: InsightBlock[]) {
  const slots = Array.from({ length: 48 }, () => 0);
  for (const block of blocks) {
    for (let minute = block.start; minute < block.end; minute += 15) slots[Math.floor(minute / 30)] += 15;
  }
  let best = 0;
  let bestSum = -1;
  for (let slot = 0; slot <= 44; slot += 1) {
    const sum = slots[slot] + slots[slot + 1] + slots[slot + 2] + slots[slot + 3];
    if (sum > bestSum) { best = slot; bestSum = sum; }
  }
  return best * 30;
}

export function focusFor(blocks: InsightBlock[], cat: number, classes: Classes) {
  const quarters = new Set<string>();
  for (const block of blocks) {
    if (classes[block.cat] !== "distraction") continue;
    for (let minute = block.start; minute < block.end; minute += 15) quarters.add(`${block.date}:${minute}`);
  }
  let distracted = 0;
  const own = blocks.filter((block) => block.cat === cat);
  for (const block of own) {
    for (let minute = block.start; minute < block.end; minute += 15) if (quarters.has(`${block.date}:${minute}`)) distracted += 15;
  }
  return { total: minutesOf(own), distracted };
}

export function titleTotals(rows: Array<{ title: string | null; start_minute: number; end_minute: number }>, category: string) {
  const plain = category.trim().toLowerCase();
  const groups = new Map<string, { title: string; minutes: number }>();
  let untitled = 0;
  for (const row of rows) {
    const title = row.title?.trim() ?? "";
    const key = title.toLowerCase();
    const minutes = row.end_minute - row.start_minute;
    if (!key || key === plain) { untitled += minutes; continue; }
    const group = groups.get(key) ?? { title, minutes: 0 };
    group.minutes += minutes;
    groups.set(key, group);
  }
  const sorted = [...groups.values()].sort((a, b) => b.minutes - a.minutes);
  if (!sorted.length) return [];
  const rest = sorted.slice(4).reduce((sum, group) => sum + group.minutes, 0);
  return [
    ...sorted.slice(0, 4),
    ...(rest ? [{ title: "Lainnya", minutes: rest }] : []),
    ...(untitled ? [{ title: "Tanpa judul", minutes: untitled }] : []),
  ];
}

export function lastWeeks(date: string, count = 8): Range[] {
  const { start } = weekRange(date);
  return Array.from({ length: count }, (_, index) => {
    const monday = shiftDateKey(start, (index - count + 1) * 7);
    return { start: monday, end: shiftDateKey(monday, 6) };
  });
}

export function streakFor(blocks: InsightBlock[], classes: Classes, today: string, targets: readonly DailyTarget[] = []) {
  const weekMinutes = new Map<string, number>();
  for (const [date, minutes] of productiveByDay(blocks, classes)) {
    const monday = weekRange(date).start;
    weekMinutes.set(monday, (weekMinutes.get(monday) ?? 0) + minutes);
  }
  const current = weekRange(today).start;
  const statuses = new Map<string, WeekStatus>();
  let streak = 0;
  let shield = true;
  let metSinceShield = 0;

  for (const [monday, minutes] of [...weekMinutes].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (minutes >= targetOn(targets, monday) * 7) {
      streak += 1;
      metSinceShield += 1;
      if (metSinceShield >= 4) shield = true;
      statuses.set(monday, "met");
    } else if (monday === current) {
      statuses.set(monday, "running");
    } else if (shield && streak > 0) {
      shield = false;
      metSinceShield = 0;
      statuses.set(monday, "protected");
    } else {
      // Nothing to protect, or no shield left: start over with a fresh shield.
      streak = 0;
      shield = true;
      statuses.set(monday, "missed");
    }
  }

  return {
    streak,
    shield,
    minutes: weekMinutes.get(current) ?? 0,
    target: targetOn(targets, current) * 7,
    weeks: lastWeeks(today).map(({ start }) => ({
      start,
      minutes: weekMinutes.get(start) ?? 0,
      status: statuses.get(start) ?? (start === current ? "running" : "empty") as WeekStatus,
    })),
  };
}
