import assert from "node:assert/strict";
import { test } from "node:test";
import { categoryIcon } from "./category-icon.ts";
import { moveItem } from "./order.ts";
import { type DayBlock, categoryHabits, draftAt, fits, joinNights, mergeDay, nextFree, placeDraft, resizeEdge, sameBlocks, settle, sharedRoomAt, sideBlocks, splitNights } from "./timeline.ts";

const block = (start: number, end: number, title = "Kerja"): DayBlock =>
  ({ start_minute: start, end_minute: end, category_id: "c", title, note: null });

test("two activities may overlap, three may not", () => {
  assert.equal(fits([block(0, 60), block(30, 90), block(60, 120)]), true);
  assert.equal(fits([block(0, 60), block(30, 90), block(45, 120)]), false);
});

const times = (list: DayBlock[]) => list.map((item) => [item.start_minute, item.end_minute]);

test("a tap continues from the previous activity", () => {
  assert.deepEqual(draftAt([block(0, 420)], 500), { from: 420, to: 1440, start: 420 });
  assert.deepEqual(draftAt([block(480, 720), block(780, 900)], 765), { from: 720, to: 780, start: 720 });
});

test("a tap far from the previous activity uses the tapped half hour", () => {
  assert.deepEqual(draftAt([block(0, 420)], 1005), { from: 420, to: 1440, start: 990 });
  assert.equal(draftAt([], 1439)?.start, 1410);
});

test("a tap on an activity is not a new activity", () => {
  assert.equal(draftAt([block(0, 420)], 419), null);
});

const study = block(300, 420, "Belajar");
const meal = block(420, 450, "Makan");
const phone = (start: number, end: number) => block(start, end, "Main HP");
const distracting = (item: DayBlock) => item.title === "Main HP";

test("a new activity may run over others, up to where two already run", () => {
  const day = [study, meal];
  assert.deepEqual(placeDraft(day, 450, 390, 510), { start: 390, end: 510, over: true, from: 0, to: 1440 });
  assert.deepEqual(placeDraft(day, 450, 450, 510), { start: 450, end: 510, over: false, from: 450, to: 1440 });
  const busy = [...day, phone(360, 420)];
  assert.deepEqual(sharedRoomAt(busy, 430), { from: 420, to: 1440 });
  assert.equal(sharedRoomAt(busy, 380), null);
  assert.equal(placeDraft(busy, 380, 380, 400), null);
  assert.equal(placeDraft(busy, 450, 300, 510)?.start, 420);
});

test("the distraction is shown beside the others, whichever starts first", () => {
  const during = phone(360, 420);
  assert.deepEqual([...sideBlocks([study, meal, during], distracting)], [during]);
  const long = phone(200, 600);
  assert.deepEqual([...sideBlocks([study, meal, long], distracting)], [long]);
  assert.deepEqual([...sideBlocks([study, meal, phone(450, 500)], distracting)], []);
});

test("without a distraction the lane with fewer, then shorter activities goes beside", () => {
  const work = block(200, 600, "Kerja");
  assert.deepEqual([...sideBlocks([study, meal, work], distracting)], [work]);
  assert.deepEqual([...sideBlocks([work, meal], distracting)], [meal]);
  const twin = block(300, 420, "Kerja");
  assert.equal(sideBlocks([study, twin], distracting).size, 1);
});

test("resizing the second activity leaves the others alone", () => {
  const during = phone(360, 420);
  const day = [study, meal, during];
  const sides = sideBlocks(day, distracting);
  assert.deepEqual(times(resizeEdge(day, during, "end", 465, sides)), [[300, 420], [420, 450], [360, 465]]);
  assert.deepEqual(times(resizeEdge(day, study, "end", 435, sides)), [[300, 435], [435, 450], [360, 420]]);
  const more = [...day, phone(435, 450)];
  assert.deepEqual(times(resizeEdge(more, during, "end", 600, sideBlocks(more, distracting)))[2], [360, 435]);
});

test("filling moves on to the next gap, then back to an earlier one", () => {
  const day = [block(0, 420), block(480, 600), block(660, 1440)];
  assert.equal(nextFree(day, 600), 600);
  assert.equal(nextFree(day, 700), 420);
  assert.equal(nextFree([block(0, 1440)], 0), null);
  assert.equal(nextFree([block(0, 600), block(60, 120)], 120), 600);
});

test("a shared edge moves both activities", () => {
  const day = [block(0, 420), block(420, 450), block(450, 600)];
  assert.deepEqual(times(resizeEdge(day, day[1], "end", 480)), [[0, 420], [420, 480], [480, 600]]);
  assert.deepEqual(times(resizeEdge(day, day[1], "start", 390)), [[0, 390], [390, 450], [450, 600]]);
});

test("an edge leaves its neighbour and itself at least 15 minutes", () => {
  const day = [block(0, 420), block(420, 450), block(450, 600)];
  assert.deepEqual(times(resizeEdge(day, day[1], "end", 900))[2], [585, 600]);
  assert.deepEqual(times(resizeEdge(day, day[1], "end", 0))[1], [420, 435]);
  assert.deepEqual(times(resizeEdge(day, day[1], "start", 0))[0], [0, 15]);
});

test("an edge stops at the next activity across a gap and at midnight", () => {
  const day = [block(60, 120), block(180, 240)];
  assert.deepEqual(times(resizeEdge(day, day[0], "end", 900)), [[60, 180], [180, 240]]);
  assert.deepEqual(times(resizeEdge(day, day[1], "end", 2000))[1], [180, 1440]);
  assert.deepEqual(times(resizeEdge(day, day[0], "start", -30))[0], [0, 120]);
});

test("an edge next to overlapping activities never makes three at once", () => {
  const day = [block(0, 60), block(30, 60), block(60, 120), block(75, 200)];
  assert.equal(fits(resizeEdge(day, day[2], "start", 90)), true);
});

test("the usual length of a category is the median", () => {
  const rows = [30, 45, 240].map((length) => ({ ...block(0, length), category_id: "makan" }));
  assert.deepEqual(categoryHabits(rows), { makan: { count: 3, minutes: 45 } });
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

const on = (activity_date: string, start: number, end: number, title = "Tidur", note: string | null = null) =>
  ({ ...block(start, end, title), note, activity_date });
const TWO_DAYS = { from: 0, to: 2865 };

test("an activity past midnight is stored as two blocks and read back as one", () => {
  const night = on("2026-12-31", 1320, 1680);
  const rows = [on("2026-12-31", 1320, 1440), on("2027-01-01", 0, 240)];
  assert.deepEqual(splitNights([night]), rows);
  assert.deepEqual(joinNights(rows), [night]);
  assert.deepEqual(splitNights([on("2026-12-31", 1320, 1440)]), [on("2026-12-31", 1320, 1440)]);
});

test("only the same activity on the next day is joined", () => {
  const tonight = on("2026-12-31", 1320, 1440);
  for (const other of [on("2027-01-01", 0, 240, "Kerja"), on("2027-01-01", 0, 240, "Tidur", "catatan"), on("2027-01-01", 15, 240), on("2027-01-02", 0, 240), on("2027-01-01", 0, 1440)]) {
    assert.equal(joinNights([tonight, other]).length, 2);
  }
  assert.equal(joinNights([tonight, on("2027-01-01", 0, 240)], () => false).length, 2);
});

test("consecutive nights are joined separately", () => {
  const nights = [on("2026-12-30", 1320, 1680), on("2026-12-31", 1380, 1800)];
  assert.deepEqual(joinNights(splitNights(nights)), nights);
});

test("two equal activities at midnight never share one morning", () => {
  const rows = [on("2026-12-31", 1320, 1440), on("2026-12-31", 1380, 1440), on("2027-01-01", 0, 240)];
  assert.deepEqual(joinNights(rows).map((item) => item.end_minute), [1680, 1440]);
});

test("an activity belongs to the day it starts on", () => {
  assert.deepEqual(settle(on("2026-12-31", 1500, 1560)), on("2027-01-01", 60, 120));
  assert.deepEqual(settle(on("2027-01-01", -60, 30)), on("2026-12-31", 1380, 1470));
  const same = on("2027-01-01", 0, 240);
  assert.equal(settle(same), same);
});

test("a drag goes past midnight up to the next activity of tomorrow", () => {
  const evening = on("2026-12-31", 1320, 1380);
  const breakfast = on("2026-12-31", 1440 + 390, 1440 + 420, "Makan");
  const day = [evening, breakfast];
  assert.deepEqual(times(resizeEdge(day, evening, "end", 1680, new Set(), TWO_DAYS))[0], [1320, 1680]);
  assert.deepEqual(times(resizeEdge(day, evening, "end", 2400, new Set(), TWO_DAYS))[0], [1320, 1830]);
  assert.deepEqual(placeDraft([breakfast], 1320, 1320, 1680, TWO_DAYS), { start: 1320, end: 1680, over: false, from: 0, to: 1830 });
  assert.equal(draftAt([breakfast], 1320, TWO_DAYS)?.to, 1830);
});

test("the edge of last night's activity does not stop today's", () => {
  const last = on("2027-01-01", -120, 240);
  const work = on("2027-01-01", 240, 300, "Kerja");
  assert.deepEqual(times(resizeEdge([last, work], work, "start", 180)), [[-120, 180], [180, 300]]);
  assert.deepEqual(times(resizeEdge([last, work], work, "start", -60))[1][0], 0);
});

test("the usual length counts a night as one activity", () => {
  const rows = splitNights([on("2026-12-30", 1320, 1680), on("2026-12-31", 1320, 1680)]);
  assert.deepEqual(categoryHabits(joinNights(rows)), { c: { count: 2, minutes: 360 } });
});

test("a category gets an icon from its name, else none", () => {
  assert.equal(categoryIcon("Tidur siang"), "sleep");
  assert.equal(categoryIcon("Main HP"), "phone");
  assert.equal(categoryIcon("Main game"), "game");
  assert.equal(categoryIcon("Belajar"), "study");
  assert.equal(categoryIcon("Shopping"), "shop");
  assert.equal(categoryIcon("Perjalanan"), "travel");
  assert.equal(categoryIcon("Personal"), null);
});
