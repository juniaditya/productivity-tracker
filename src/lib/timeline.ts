export type DayBlock = {
  start_minute: number;
  end_minute: number;
  category_id: string;
  title: string | null;
  note: string | null;
};

type Slot = Pick<DayBlock, "start_minute" | "end_minute">;

const STEP = 15;
const FULL_GAP = 180;

/** At most two activities may share a 15-minute slot. All blocks belong to one day. */
export function fits(blocks: Slot[]) {
  return blocks.every(({ start_minute: minute }) =>
    blocks.filter((block) => block.start_minute <= minute && block.end_minute > minute).length <= 2);
}

/**
 * The slot a tap on an empty minute stands for: the whole gap when it is three hours
 * or shorter, otherwise one hour. `now` keeps today's past gaps from running into the future.
 */
export function gapAt(blocks: Slot[], minute: number, now?: number): Slot {
  let from = 0;
  let to = 1440;
  let occupied = false;
  for (const block of blocks) {
    if (block.end_minute <= minute) from = Math.max(from, block.end_minute);
    else if (block.start_minute > minute) to = Math.min(to, block.start_minute);
    else occupied = true;
  }
  if (occupied) {
    const start = Math.min(minute, 1380);
    return { start_minute: start, end_minute: start + 60 };
  }
  if (now !== undefined && now > minute) to = Math.min(to, Math.max(now, minute + STEP));
  if (to - from <= FULL_GAP) return { start_minute: from, end_minute: to };
  const start = Math.min(minute, to - 60);
  return { start_minute: start, end_minute: start + 60 };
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
