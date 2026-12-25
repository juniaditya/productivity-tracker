type Ordered = { id: string; sort_order: number };

/** Moves one item a step up or down and renumbers the list. `changed` holds the rows to save. */
export function moveItem<T extends Ordered>(list: T[], id: string, step: -1 | 1) {
  const from = list.findIndex((item) => item.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= list.length) return { list, changed: [] as T[] };
  const moved = [...list];
  [moved[from], moved[to]] = [moved[to], moved[from]];
  const next = moved.map((item, index) => ({ ...item, sort_order: (index + 1) * 10 }));
  const before = new Map(list.map((item) => [item.id, item.sort_order]));
  return { list: next, changed: next.filter((item) => before.get(item.id) !== item.sort_order) };
}
