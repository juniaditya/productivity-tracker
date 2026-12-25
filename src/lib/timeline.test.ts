import assert from "node:assert/strict";
import { test } from "node:test";
import { moveItem } from "./order.ts";
import { type DayBlock, fits, gapAt, mergeDay, sameBlocks } from "./timeline.ts";

const block = (start: number, end: number, title = "Kerja"): DayBlock =>
  ({ start_minute: start, end_minute: end, category_id: "c", title, note: null });

test("two activities may overlap, three may not", () => {
  assert.equal(fits([block(0, 60), block(30, 90), block(60, 120)]), true);
  assert.equal(fits([block(0, 60), block(30, 90), block(45, 120)]), false);
});

test("a tap fills a short gap completely", () => {
  assert.deepEqual(gapAt([block(480, 720), block(780, 900)], 735), { start_minute: 720, end_minute: 780 });
});

test("a tap in a long gap gives one hour inside the gap", () => {
  assert.deepEqual(gapAt([block(0, 390)], 600), { start_minute: 600, end_minute: 660 });
  assert.deepEqual(gapAt([block(1200, 1260)], 1185), { start_minute: 1140, end_minute: 1200 });
  assert.deepEqual(gapAt([], 1425), { start_minute: 1380, end_minute: 1440 });
});

test("a past gap today stops at the current time", () => {
  assert.deepEqual(gapAt([block(480, 780)], 840, 885), { start_minute: 780, end_minute: 885 });
  assert.deepEqual(gapAt([block(480, 780)], 1200, 885), { start_minute: 1200, end_minute: 1260 });
});

test("a tap on an occupied minute adds one overlapping hour", () => {
  assert.deepEqual(gapAt([block(480, 720)], 600), { start_minute: 600, end_minute: 660 });
});

test("merge keeps additions from both devices", () => {
  const a = block(0, 60, "A");
  const phone = block(60, 120, "HP");
  const laptop = block(120, 180, "Laptop");
  assert.deepEqual(mergeDay([a], [a, phone], [a, laptop]), { kept: [a, laptop], incoming: [phone] });
});

test("merge follows a deletion elsewhere but keeps a local edit of the same block", () => {
  const a = block(0, 60, "A");
  assert.deepEqual(mergeDay([a], [], [a]), { kept: [], incoming: [] });
  const edited = block(0, 90, "A");
  assert.deepEqual(mergeDay([a], [], [edited]), { kept: [edited], incoming: [] });
});

test("merge does not bring back a block deleted here", () => {
  const a = block(0, 60, "A");
  assert.deepEqual(mergeDay([a], [a], []), { kept: [], incoming: [] });
});

test("a day that was never read keeps everything on the server", () => {
  const stored = [block(0, 60, "A"), block(60, 120, "B")];
  const added = block(600, 660, "Baru");
  assert.deepEqual(mergeDay([], stored, [added]), { kept: [added], incoming: stored });
});

test("sameBlocks ignores order but counts duplicates", () => {
  const a = block(0, 60, "A");
  const b = block(60, 120, "B");
  assert.equal(sameBlocks([a, b], [b, a]), true);
  assert.equal(sameBlocks([a, a], [a, b]), false);
});

test("moveItem renumbers and reports only changed rows", () => {
  const list = [{ id: "a", sort_order: 10 }, { id: "b", sort_order: 20 }, { id: "c", sort_order: 30 }];
  const { list: next, changed } = moveItem(list, "b", -1);
  assert.deepEqual(next.map((item) => item.id), ["b", "a", "c"]);
  assert.deepEqual(changed.map((item) => item.id), ["b", "a"]);
  assert.deepEqual(moveItem(list, "a", -1).changed, []);
});
