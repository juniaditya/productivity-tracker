export type DayBlock = {
  start_minute: number;
  end_minute: number;
  category_id: string;
  title: string | null;
  note: string | null;
};

type Slot = Pick<DayBlock, "start_minute" | "end_minute">;

const STEP = 15;
const NEAR = 180;

/** At most two activities may share a 15-minute slot. All blocks belong to one day. */
export function fits(blocks: Slot[]) {
  return blocks.every(({ start_minute: minute }) =>
    blocks.filter((block) => block.start_minute <= minute && block.end_minute > minute).length <= 2);
}

/** The empty stretch around a minute, or null when an activity already covers it. */
export function roomAt(blocks: Slot[], minute: number) {
  let from = 0;
  let to = 1440;
  for (const block of blocks) {
    if (block.end_minute <= minute) from = Math.max(from, block.end_minute);
    else if (block.start_minute > minute) to = Math.min(to, block.start_minute);
    else return null;
  }
  return { from, to };
}

/** The stretch around a minute where one more activity still fits, or null when two already run. */
export function sharedRoomAt(blocks: Slot[], minute: number) {
  const pairs = blocks.flatMap((a, index) => blocks.slice(index + 1).map((b) => ({
    start_minute: Math.max(a.start_minute, b.start_minute),
    end_minute: Math.min(a.end_minute, b.end_minute),
  })));
  return roomAt(pairs.filter((pair) => pair.start_minute < pair.end_minute), minute);
}

/**
 * Fits a new activity to the wanted range, which may run over one other activity at a time.
 * `anchor` is a minute the new activity already covers. `over` tells that it now shares time;
 * `from` and `to` are how far it can grow without a change of that.
 */
export function placeDraft(blocks: Slot[], anchor: number, from: number, to: number) {
  const limit = sharedRoomAt(blocks, anchor);
  if (!limit) return null;
  const start = Math.max(limit.from, from);
  const end = Math.min(limit.to, to);
  const over = blocks.some((block) => block.start_minute < end && block.end_minute > start);
  return { start, end, over, ...(over ? limit : roomAt(blocks, start) ?? limit) };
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
export function draftAt(blocks: Slot[], minute: number) {
  const room = roomAt(blocks, minute);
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
export function resizeEdge<T extends Slot>(day: T[], target: T, edge: "start" | "end", minute: number, sides = new Set<T>()): T[] {
  const beside = sides.has(target);
  const others = day.filter((block) => block !== target && sides.has(block) === beside);
  let at: number;
  let joined: T[];
  if (edge === "end") {
    const after = others.filter((block) => block.start_minute >= target.end_minute);
    joined = beside ? [] : after.filter((block) => block.start_minute === target.end_minute);
    const limit = joined.length
      ? Math.min(...joined.map((block) => block.end_minute - STEP))
      : Math.min(1440, ...after.map((block) => block.start_minute));
    at = Math.max(target.start_minute + STEP, Math.min(limit, minute));
  } else {
    const before = others.filter((block) => block.end_minute <= target.start_minute);
    joined = beside ? [] : before.filter((block) => block.end_minute === target.start_minute);
    const limit = joined.length
      ? Math.max(...joined.map((block) => block.start_minute + STEP))
      : Math.max(0, ...before.map((block) => block.end_minute));
    at = Math.min(target.end_minute - STEP, Math.max(limit, minute));
  }
  const next = day.map((block) => {
    if (block === target) return { ...block, [edge === "end" ? "end_minute" : "start_minute"]: at };
    if (joined.includes(block)) return { ...block, [edge === "end" ? "start_minute" : "end_minute"]: at };
    return block;
  });
  return fits(next) ? next : day;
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
