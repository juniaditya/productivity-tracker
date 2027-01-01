import { shiftDateKey } from "./date.ts";

export type DayBlock = {
  start_minute: number;
  end_minute: number;
  category_id: string;
  title: string | null;
  note: string | null;
};

type Slot = Pick<DayBlock, "start_minute" | "end_minute">;
/** Minutes count from midnight of one day; 1440 and up is the next day, below 0 the previous one. */
type Room = { from: number; to: number };
type Dated = Slot & { activity_date: string; category_id: string; title?: string | null; note?: string | null };

const DAY: Room = { from: 0, to: 1440 };

const STEP = 15;
const NEAR = 180;

/** At most two activities may share a 15-minute slot. All blocks count from the same midnight. */
export function fits(blocks: Slot[]) {
  return blocks.every(({ start_minute: minute }) =>
    blocks.filter((block) => block.start_minute <= minute && block.end_minute > minute).length <= 2);
}

/** The empty stretch around a minute, or null when an activity already covers it. */
export function roomAt(blocks: Slot[], minute: number, limits = DAY) {
  let { from, to } = limits;
  for (const block of blocks) {
    if (block.end_minute <= minute) from = Math.max(from, block.end_minute);
    else if (block.start_minute > minute) to = Math.min(to, block.start_minute);
    else return null;
  }
  return { from, to };
}

/** The stretch around a minute where one more activity still fits, or null when two already run. */
export function sharedRoomAt(blocks: Slot[], minute: number, limits = DAY) {
  const pairs = blocks.flatMap((a, index) => blocks.slice(index + 1).map((b) => ({
    start_minute: Math.max(a.start_minute, b.start_minute),
    end_minute: Math.min(a.end_minute, b.end_minute),
  })));
  return roomAt(pairs.filter((pair) => pair.start_minute < pair.end_minute), minute, limits);
}

/**
 * Fits a new activity to the wanted range, which may run over one other activity at a time.
 * `anchor` is a minute the new activity already covers. `over` tells that it now shares time;
 * `from` and `to` are how far it can grow without a change of that.
 */
export function placeDraft(blocks: Slot[], anchor: number, from: number, to: number, limits = DAY) {
  const limit = sharedRoomAt(blocks, anchor, limits);
  if (!limit) return null;
  const start = Math.max(limit.from, from);
  const end = Math.min(limit.to, to);
  const over = blocks.some((block) => block.start_minute < end && block.end_minute > start);
  return { start, end, over, ...(over ? limit : roomAt(blocks, start, limits) ?? limit) };
}

/**
 * Of the activities that share time, the ones shown beside the others. Each connected group has
 * two lanes: the more distracting one goes to the side, else the one with fewer or shorter activities.
 */
export function sideBlocks<T extends Slot>(day: T[], distracting: (block: T) => boolean) {
  const sides = new Set<T>();
  let lanes: [T[], T[]] = [[], []];
  let ends = [0, 0];
  const minutes = (list: T[]) => list.reduce((sum, block) => sum + block.end_minute - block.start_minute, 0);
  const share = (list: T[]) => minutes(list.filter(distracting)) / minutes(list);
  const close = () => {
    const [first, second] = lanes;
    if (second.length) {
      const order = share(second) - share(first) || first.length - second.length || minutes(first) - minutes(second);
      for (const block of order < 0 ? first : second) sides.add(block);
    }
    lanes = [[], []];
  };
  for (const block of [...day].sort((a, b) => a.start_minute - b.start_minute || b.end_minute - a.end_minute)) {
    if (block.start_minute >= Math.max(...ends)) {
      close();
      ends = [0, 0];
    }
    const lane = ends[0] <= block.start_minute ? 0 : 1;
    lanes[lane].push(block);
    ends[lane] = block.end_minute;
  }
  close();
  return sides;
}

/**
 * Where a new activity starts after a tap: right after the previous one when that is within
 * three hours or the whole gap is that short, otherwise the tapped half hour.
 */
export function draftAt(blocks: Slot[], minute: number, limits = DAY) {
  const room = roomAt(blocks, minute, limits);
  if (!room) return null;
  const near = room.to - room.from <= NEAR || minute - room.from <= NEAR;
  return { ...room, start: near ? room.from : Math.floor(minute / 30) * 30 };
}

/** The first empty minute from `after` on, else the first of the day, else null for a full day. */
export function nextFree(blocks: Slot[], after: number) {
  const free: number[] = [];
  let covered = 0;
  for (const block of [...blocks].sort((a, b) => a.start_minute - b.start_minute)) {
    if (block.start_minute > covered) free.push(covered);
    covered = Math.max(covered, block.end_minute);
  }
  if (covered < 1440) free.push(covered);
  return free.find((minute) => minute >= after) ?? free[0] ?? null;
}

/**
 * Moves one edge of an activity. Neighbours that touch this edge move along, so a chain
 * stays closed; across a gap the edge stops at the next activity. Activities in `sides` run
 * beside the others: they never push anything, and nothing pushes them.
 */
export function resizeEdge<T extends Slot>(day: T[], target: T, edge: "start" | "end", minute: number, sides = new Set<T>(), limits = DAY): T[] {
  const beside = sides.has(target);
  const others = day.filter((block) => block !== target && sides.has(block) === beside);
  let at: number;
  let joined: T[];
  if (edge === "end") {
    const after = others.filter((block) => block.start_minute >= target.end_minute);
    joined = beside ? [] : after.filter((block) => block.start_minute === target.end_minute);
    const limit = joined.length
      ? Math.min(limits.to, ...joined.map((block) => block.end_minute - STEP))
      : Math.min(limits.to, ...after.map((block) => block.start_minute));
    at = Math.max(target.start_minute + STEP, Math.min(limit, minute));
  } else {
    const before = others.filter((block) => block.end_minute <= target.start_minute);
    joined = beside ? [] : before.filter((block) => block.end_minute === target.start_minute);
    const limit = joined.length
      ? Math.max(limits.from, ...joined.map((block) => block.start_minute + STEP))
      : Math.max(limits.from, ...before.map((block) => block.end_minute));
    at = Math.min(target.end_minute - STEP, Math.max(limit, minute));
  }
  const next = day.map((block) => {
    if (block === target) return { ...block, [edge === "end" ? "end_minute" : "start_minute"]: at };
    if (joined.includes(block)) return { ...block, [edge === "end" ? "start_minute" : "end_minute"]: at };
    return block;
  });
  return fits(next) ? next : day;
}

/** As the database stores it: an activity past midnight becomes two blocks, one per day. */
export function splitNights<T extends Dated>(blocks: T[]): T[] {
  return blocks.flatMap((block) => (block.end_minute <= 1440 ? [block] : [
    { ...block, end_minute: 1440 },
    { ...block, activity_date: shiftDateKey(block.activity_date, 1), start_minute: 0, end_minute: block.end_minute - 1440 },
  ]));
}

/**
 * The reverse of `splitNights`: a block up to midnight and an equal one that starts the next day
 * are one activity. `may` can refuse a pair. A block of a whole day never ends a night.
 */
export function joinNights<T extends Dated>(rows: T[], may: (tonight: T, tomorrow: T) => boolean = () => true): T[] {
  const same = (block: T, date: string) => JSON.stringify([date, block.category_id, block.title ?? null, block.note ?? null]);
  const mornings = new Map<string, T[]>();
  for (const row of rows) {
    if (row.start_minute !== 0 || row.end_minute >= 1440) continue;
    const key = same(row, row.activity_date);
    mornings.set(key, [...mornings.get(key) ?? [], row]);
  }
  const used = new Set<T>();
  const joined = rows.map((row) => {
    if (row.end_minute !== 1440) return row;
    const morning = mornings.get(same(row, shiftDateKey(row.activity_date, 1)))?.find((other) => !used.has(other) && may(row, other));
    if (!morning) return row;
    used.add(morning);
    return { ...row, end_minute: 1440 + morning.end_minute };
  });
  return rows.flatMap((row, index) => (used.has(row) ? [] : [joined[index]]));
}

/** Gives an activity to the day it starts on. */
export function settle<T extends Slot & { activity_date: string }>(block: T): T {
  const days = Math.floor(block.start_minute / 1440);
  return days ? {
    ...block,
    activity_date: shiftDateKey(block.activity_date, days),
    start_minute: block.start_minute - days * 1440,
    end_minute: block.end_minute - days * 1440,
  } : block;
}

/** Per category: how often it was used and its median length, from recent activities. */
export function categoryHabits(rows: Array<Slot & { category_id: string }>) {
  const lengths: Record<string, number[]> = {};
  for (const row of rows) (lengths[row.category_id] ??= []).push(row.end_minute - row.start_minute);
  return Object.fromEntries(Object.entries(lengths).map(([id, list]) => {
    const sorted = list.sort((a, b) => a - b);
    return [id, { count: sorted.length, minutes: sorted[Math.floor((sorted.length - 1) / 2)] }];
  }));
}

const key = (block: DayBlock) =>
  JSON.stringify([block.start_minute, block.end_minute, block.category_id, block.title, block.note]);

function subtract<T extends DayBlock>(list: T[], other: DayBlock[]) {
  const counts = new Map<string, number>();
  for (const block of other) counts.set(key(block), (counts.get(key(block)) ?? 0) + 1);
  return list.filter((block) => {
    const left = counts.get(key(block)) ?? 0;
    if (left) counts.set(key(block), left - 1);
    return !left;
  });
}

export function sameBlocks(a: DayBlock[], b: DayBlock[]) {
  return a.length === b.length && !subtract(a, b).length;
}

/**
 * Brings changes another device made to a day into the local copy. `base` is what the
 * server held when this device last read or wrote the day. A block edited on both
 * sides is kept twice rather than losing one version.
 */
export function mergeDay<T extends DayBlock>(base: DayBlock[], server: DayBlock[], local: T[]) {
  return {
    kept: subtract(local, subtract(base, server)),
    incoming: subtract(subtract(server, base), local),
  };
}
