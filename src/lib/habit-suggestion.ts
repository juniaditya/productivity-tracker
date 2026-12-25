import type { HabitRule, TimeBlock } from "./types.ts";

export type MinutesByDay = Map<string, number>;
type Row = Pick<TimeBlock, "activity_date" | "start_minute" | "end_minute" | "category_id">;

const minutesKey = (categoryId: string, date: string) => `${categoryId}:${date}`;

/** Minutes per category per date, as recorded in Timeline. */
export function minutesByDay(rows: Row[]): MinutesByDay {
  const totals: MinutesByDay = new Map();
  for (const row of rows) {
    const key = minutesKey(row.category_id, row.activity_date);
    totals.set(key, (totals.get(key) ?? 0) + row.end_minute - row.start_minute);
  }
  return totals;
}

/** The recorded minutes when they reach the habit's threshold, otherwise null. */
export function suggestedMinutes(rule: HabitRule | undefined, date: string, minutes: MinutesByDay) {
  if (!rule) return null;
  const recorded = minutes.get(minutesKey(rule.category_id, date)) ?? 0;
  return recorded > 0 && recorded >= rule.threshold_minutes ? recorded : null;
}
