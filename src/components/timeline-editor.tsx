"use client";

import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  CloudOff,
  Copy,
  Loader2,
  Plus,
  Undo2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type Draft, draftEnd, TimelinePopup } from "@/components/timeline-popup";
import {
  dateKeyInTimeZone,
  formatDateKey,
  shiftDateKey,
  sundayWeekRange,
} from "@/lib/date";
import { formatDuration, minuteLabel, textColor } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { categoryHabits, type DayBlock, draftAt, fits, mergeDay, nextFree, placeDraft, resizeEdge, roomAt, sameBlocks, sharedRoomAt, sideBlocks } from "@/lib/timeline";
import type { Category, TimeBlock } from "@/lib/types";

type ViewMode = "week" | "day";

type CalendarBlock = TimeBlock & {
  client_id: string;
};

type Popup = { mode: "new"; draft: Draft } | { mode: "edit"; id: string };

/** `before` holds the replaced versions, `ids` every activity the step touched. */
type UndoStep = { before: CalendarBlock[]; ids: string[]; popup: Popup | null; tag?: string };

type Sweep = { date: string; start: number; end: number; over: boolean };

/** `swept` and `latest` hold the last position: on release the screen may not have caught up yet. */
type Gesture = {
  pointerId: number;
  touch: boolean;
  date: string;
  startX: number;
  startY: number;
  y: number;
  moved: boolean;
} & (
  /** `room` is the empty stretch it started in, or null when it started on an activity. */
  | { kind: "empty"; anchor: number; room: { from: number; to: number } | null; swept?: Sweep }
  | { kind: "block"; anchor: number; original: CalendarBlock; moving: boolean }
  | { kind: "edge"; edge: "start" | "end"; id: string; day: CalendarBlock[] }
  | { kind: "draft-edge"; edge: "start" | "end"; before: Draft; latest: Draft; popup: Popup | null }
);

type SavePayloadDay = {
  activity_date: string;
  blocks: DayBlock[];
};

/** `reload`: another device changed the same hours and both versions cannot stand together. */
type Failure = { label: string; reload?: boolean };

/** `undoable`: offers to take back the latest step. */
type Notice = { text: string; error?: boolean; undoable?: boolean };

type Props = {
  initialDate: string;
  initialRangeStart: string;
  timezone: string;
  initialCategories: Category[];
  initialBlocks: TimeBlock[];
  recentBlocks: Array<Pick<TimeBlock, "category_id" | "start_minute" | "end_minute">>;
};

/** Height of an hour while an activity is open on a phone; otherwise the whole day fits the screen. */
const ZOOM_HOUR = 66;
const MIN_HOUR = 12;
const PAD = 10;
const SNAP = 15;
/** How far a drag must pass a neighbour before it runs over it, so that touching it stays easy. */
const HOLD_BACK_PX = 12;
const HOLD_MS = 420;
const DRAG_THRESHOLD = 8;
/** Shorter than this, an activity is hard to hit, so taps close by count too. */
const EASY_TAP_PX = 22;
const TAP_MARGIN_PX = 9;
const SAVE_DELAY_MS = 550;
const RETRY_DELAY_MS = 15_000;
const BLOCK_COLUMNS = "id,activity_date,start_minute,end_minute,category_id,title,note,source";
const TOO_MANY = "Sudah ada dua aktivitas di jam itu.";

function makeClientId(block?: TimeBlock) {
  if (block?.id) return `db:${block.id}`;
  return `local:${Date.now().toString(36)}:${Math.random().toString(36).slice(2)}`;
}

function hydrateBlocks(blocks: TimeBlock[]): CalendarBlock[] {
  return blocks.map((block) => ({
    ...block,
    title: block.title ?? null,
    client_id: makeClientId(block),
  }));
}

function snapMinute(value: number) {
  return Math.max(0, Math.min(1440, Math.round(value / SNAP) * SNAP));
}

function snapDelta(value: number) {
  return Math.round(value / SNAP) * SNAP;
}

function clampBlockStart(value: number, duration: number) {
  return Math.max(0, Math.min(1440 - duration, snapMinute(value)));
}

/** Read from the screen, so it also holds while the calendar is zooming. */
function minuteAt(clientY: number, grid: HTMLElement) {
  const rect = grid.getBoundingClientRect();
  return ((clientY - rect.top) / rect.height) * 1440;
}

/** A length on the calendar. `--hour` changes while the calendar zooms. */
const at = (minute: number, extra = 0) => `calc(var(--hour, 28px) * ${minute / 60} + ${extra}px)`;

function gapsBetween(blocks: CalendarBlock[]) {
  const gaps: Array<{ from: number; to: number }> = [];
  let covered: number | null = null;
  for (const block of [...blocks].sort((a, b) => a.start_minute - b.start_minute)) {
    if (covered !== null && block.start_minute > covered) gaps.push({ from: covered, to: block.start_minute });
    covered = Math.max(covered ?? 0, block.end_minute);
  }
  return gaps;
}

function canPlace(candidate: CalendarBlock, blocks: CalendarBlock[]) {
  return fits([
    ...blocks.filter((block) => block.client_id !== candidate.client_id && block.activity_date === candidate.activity_date),
    candidate,
  ]);
}

function shortDate(dateKey: string, options: Intl.DateTimeFormatOptions = {}) {
  return formatDateKey(dateKey, { weekday: undefined, day: "numeric", month: "short", year: undefined, ...options });
}

function getCurrentMinute(timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return Number(values.hour ?? 0) * 60 + Number(values.minute ?? 0);
}

function timeZoneLabel(timeZone: string) {
  return new Intl.DateTimeFormat("id-ID", { timeZone, timeZoneName: "short" })
    .formatToParts(new Date())
    .find((part) => part.type === "timeZoneName")?.value;
}

async function fetchDays(dates: string[]) {
  const supabase = createClient();
  // Without a session the database answers with zero rows, which must not pass for an empty day.
  const { data: auth } = await supabase.auth.getSession();
  if (!auth.session) throw new Error("Unauthorized");
  const { data, error } = await supabase
    .from("time_blocks")
    .select(BLOCK_COLUMNS)
    .in("activity_date", dates)
    .order("activity_date")
    .order("start_minute");
  if (error) throw new Error(error.message);
  return (data ?? []) as TimeBlock[];
}

async function postDays(days: SavePayloadDay[], keepalive = false) {
  const response = await fetch("/api/timeline/save", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "same-origin",
    keepalive,
    body: JSON.stringify({ days }),
  });
  const payload = await response.json().catch(() => ({}));
  // An expired session is redirected to the login page, which also answers with 200.
  if (!payload.ok) throw new Error(payload.error || "Unauthorized");
}

class ConflictError extends Error {}

function toFailure(error: unknown): Failure {
  const message = error instanceof Error ? error.message : "";
  if (error instanceof ConflictError) return { label: message, reload: true };
  if (/fetch|network|load failed/i.test(message)) return { label: "Menunggu koneksi" };
  if (message === "Unauthorized") return { label: "Sesi habis, masuk lagi" };
  return { label: "Gagal tersimpan, coba lagi" };
}

const byDate = (blocks: TimeBlock[], date: string) => blocks.filter((block) => block.activity_date === date);

export function TimelineEditor({
  initialDate,
  initialRangeStart,
  timezone,
  initialCategories,
  initialBlocks,
  recentBlocks,
}: Props) {
  const router = useRouter();
  const categoryMap = useMemo(
    () => new Map(initialCategories.map((category) => [category.id, category])),
    [initialCategories],
  );

  const [blocks, setBlocks] = useState<CalendarBlock[]>(() => hydrateBlocks(initialBlocks));
  const blocksRef = useRef(blocks);
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [rangeStart, setRangeStart] = useState(initialRangeStart);
  const [viewMode, setViewMode] = useState<ViewMode>("week");
  const viewTouched = useRef(false);
  const [popup, setPopup] = useState<Popup | null>(null);
  const [sweep, setSweep] = useState<Sweep | null>(null);
  const [undoSteps, setUndoSteps] = useState<UndoStep[]>([]);
  const [revision, setRevision] = useState(0);
  const habits = useMemo(() => categoryHabits(recentBlocks), [recentBlocks]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dirtyDates, setDirtyDates] = useState<Set<string>>(() => new Set());
  const dirtyDatesRef = useRef(dirtyDates);
  const dateVersionsRef = useRef<Record<string, number>>({});
  // What the server held for each day when this device last read or wrote it.
  const [initialServerDays] = useState(() => Object.fromEntries(
    Array.from({ length: 7 }, (_, index) => shiftDateKey(initialRangeStart, index))
      .map((date) => [date, byDate(initialBlocks, date).map(normalize)]),
  ));
  const serverDaysRef = useRef<Record<string, DayBlock[]>>(initialServerDays);
  // Saves without a confirmed answer: the server may hold them even though we saw a failure.
  const attemptsRef = useRef<Record<string, DayBlock[]>>({});
  const saveChain = useRef<Promise<boolean>>(Promise.resolve(true));
  const gestureRef = useRef<Gesture | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const timelineGridRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const weekHeaderRef = useRef<HTMLDivElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const openerRef = useRef<Element | null>(null);
  const hourRef = useRef(0);
  const zoomFrameRef = useRef(0);
  const backGuardRef = useRef(false);
  const [viewHeight, setViewHeight] = useState(0);
  const [popupHeight, setPopupHeight] = useState(0);
  const [, setClockTick] = useState(0);
  const [compact, setCompact] = useState(false);

  const rangeEnd = shiftDateKey(rangeStart, 6);
  const weekDates = Array.from({ length: 7 }, (_, index) => shiftDateKey(rangeStart, index));
  const visibleDates = viewMode === "week" ? weekDates : [selectedDate];
  const todayKey = dateKeyInTimeZone(new Date(), timezone);
  const currentMinute = getCurrentMinute(timezone);
  const visibleBlocks = blocks.filter((block) => visibleDates.includes(block.activity_date));
  const editing = popup?.mode === "edit" ? blocks.find((block) => block.client_id === popup.id) ?? null : null;
  const draft = popup?.mode === "new" ? popup.draft : null;
  const open = Boolean(editing || draft);
  const subject = editing
    ? { date: editing.activity_date, start: editing.start_minute, end: editing.end_minute }
    : draft ? { date: draft.date, start: draft.start, end: draftEnd(draft) } : null;
  const popupKey = popup?.mode === "edit" ? popup.id : popup?.mode ?? null;

  // The whole day fits the screen. A very low screen scrolls instead of becoming unreadable.
  const fitHour = Math.max(MIN_HOUR, (viewHeight - 2 * PAD) / 24);
  const scrolls = viewHeight > 0 && fitHour === MIN_HOUR;
  const zoomed = compact && open;
  const hour = zoomed ? ZOOM_HOUR : fitHour;

  useEffect(() => {
    const narrow = window.matchMedia("(max-width: 767px)");
    // A phone on its side has no room for a popup below the calendar, so it goes beside it.
    const low = window.matchMedia("(max-height: 500px)");
    const apply = () => {
      if (!viewTouched.current) setViewMode(narrow.matches || low.matches ? "day" : "week");
      setCompact(narrow.matches && !low.matches);
    };
    apply();
    for (const media of [narrow, low]) media.addEventListener("change", apply);
    return () => { for (const media of [narrow, low]) media.removeEventListener("change", apply); };
  }, []);

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const measure = () => setViewHeight(scroller.clientHeight - (weekHeaderRef.current?.offsetHeight ?? 0));
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    measure();
    return () => observer.disconnect();
  }, [viewMode]);

  useLayoutEffect(() => {
    const panel = popupRef.current;
    if (!panel) return;
    const observer = new ResizeObserver(() => setPopupHeight(panel.offsetHeight));
    observer.observe(panel);
    return () => observer.disconnect();
  }, [popupKey]);

  /** Moves the calendar to an hour height and scroll position together, so the day never jumps. */
  function zoomTo(nextHour: number, nextScroll: number) {
    const scroller = scrollRef.current;
    const grid = timelineGridRef.current;
    if (!scroller || !grid) return;
    cancelAnimationFrame(zoomFrameRef.current);
    const fromHour = hourRef.current;
    const fromScroll = scroller.scrollTop;
    const apply = (part: number) => {
      hourRef.current = fromHour + (nextHour - fromHour) * part;
      contentRef.current?.style.setProperty("--hour", `${hourRef.current}px`);
      scroller.scrollTop = fromScroll + (nextScroll - fromScroll) * part;
    };
    if (!fromHour || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return apply(1);
    const began = performance.now();
    const frame = (time: number) => {
      const part = Math.min(1, Math.max(0, (time - began) / 200));
      apply(1 - (1 - part) ** 3);
      if (part < 1) zoomFrameRef.current = requestAnimationFrame(frame);
    };
    zoomFrameRef.current = requestAnimationFrame(frame);
  }

  useEffect(() => () => cancelAnimationFrame(zoomFrameRef.current), []);

  const subjectStart = subject?.start;
  const subjectEnd = subject?.end;
  const subjectDate = subject?.date;

  // Fits the day, or on a phone zooms in and keeps the open activity above the popup.
  const aim = useEffectEvent(() => {
    const scroller = scrollRef.current;
    const content = contentRef.current;
    if (!scroller || !content || !viewHeight) return;
    const cover = zoomed && popupRef.current
      ? Math.max(0, scroller.getBoundingClientRect().bottom - (window.innerHeight - popupRef.current.offsetHeight))
      : 0;
    content.style.paddingBottom = `${PAD + cover}px`;
    if (gestureRef.current?.kind === "edge" || gestureRef.current?.kind === "draft-edge") return;
    if (!zoomed || subjectStart === undefined || subjectEnd === undefined) {
      const first = !hourRef.current;
      zoomTo(hour, !scrolls ? 0 : first ? Math.max(0, currentMinute / 60 * hour - viewHeight / 2) : scroller.scrollTop);
      return;
    }
    const room = viewHeight - cover;
    const top = PAD + subjectStart / 60 * hour;
    const bottom = PAD + subjectEnd / 60 * hour;
    const now = scroller.scrollTop;
    if (hourRef.current === hour && bottom - now <= room - 48 && (top >= now + 8 || bottom - top > room - 96)) return;
    const next = bottom - top < room - 96 ? (top + bottom - room) / 2 : bottom - room + 48;
    zoomTo(hour, Math.max(0, Math.min(2 * PAD + 24 * hour - room, next)));
  });

  useLayoutEffect(() => { aim(); }, [hour, viewHeight, popupKey, popupHeight, subjectStart, subjectEnd, revision]);

  const beside = open && !compact && viewMode === "week";
  const placePopup = useEffectEvent(() => {
    const panel = popupRef.current;
    const grid = timelineGridRef.current?.getBoundingClientRect();
    if (!panel || !grid || !beside || subjectDate === undefined || subjectStart === undefined) return;
    const column = grid.width / 7;
    const left = grid.left + visibleDates.indexOf(subjectDate) * column;
    const right = left + column + 10;
    const x = right + panel.offsetWidth + 8 <= window.innerWidth ? right : left - panel.offsetWidth - 10;
    const y = grid.top + subjectStart / 1440 * grid.height - 40;
    panel.style.left = `${Math.max(8, Math.min(window.innerWidth - panel.offsetWidth - 8, x))}px`;
    panel.style.top = `${Math.max(8, Math.min(window.innerHeight - panel.offsetHeight - 8, y))}px`;
  });

  // Placed once per activity and day, so its buttons do not run away while the time is adjusted.
  useLayoutEffect(() => { placePopup(); }, [beside, popupKey, subjectDate, popupHeight, viewHeight]);

  const onOpened = useEffectEvent(() => {
    if (!popupRef.current?.contains(document.activeElement)) openerRef.current = document.activeElement;
    popupRef.current?.focus({ preventScroll: true });
  });

  useEffect(() => { if (popupKey) onOpened(); }, [popupKey]);

  // On a phone or tablet the back button closes the popup: an extra history entry absorbs it.
  useEffect(() => {
    if (!open || backGuardRef.current || !(compact || window.matchMedia("(pointer: coarse)").matches)) return;
    backGuardRef.current = true;
    window.history.pushState(null, "", window.location.href);
  }, [open, compact]);

  const onBack = useEffectEvent(() => {
    if (!backGuardRef.current) return;
    backGuardRef.current = false;
    if (popup) closePopup();
    else window.history.back();
  });

  useEffect(() => {
    const handle = () => onBack();
    window.addEventListener("popstate", handle);
    return () => window.removeEventListener("popstate", handle);
  }, []);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape" && popup && !gestureRef.current) return closePopup();
    const typing = event.target instanceof HTMLElement && event.target.closest("input, textarea, select");
    if (event.key.toLowerCase() === "z" && (event.ctrlKey || event.metaKey) && !event.shiftKey && !typing && undoSteps.length) {
      event.preventDefault();
      undo();
    }
  });

  useEffect(() => {
    const handle = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setClockTick((value) => value + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function setView(mode: ViewMode) {
    viewTouched.current = true;
    setViewMode(mode);
  }

  function normalize(block: DayBlock): DayBlock {
    return {
      start_minute: block.start_minute,
      end_minute: block.end_minute,
      category_id: block.category_id,
      title: block.title?.trim() || categoryMap.get(block.category_id)?.name || null,
      note: block.note?.trim() || null,
    };
  }

  function replaceDirty(next: Set<string>) {
    dirtyDatesRef.current = next;
    setDirtyDates(next);
  }

  function markDatesDirty(...dates: string[]) {
    for (const date of dates) dateVersionsRef.current[date] = (dateVersionsRef.current[date] ?? 0) + 1;
    replaceDirty(new Set([...dirtyDatesRef.current, ...dates]));
  }

  function replaceBlocks(next: CalendarBlock[]) {
    blocksRef.current = next;
    setBlocks(next);
  }

  function mutateBlocks(updater: (current: CalendarBlock[]) => CalendarBlock[]) {
    replaceBlocks(updater(blocksRef.current));
  }

  function updateBlock(clientId: string, updater: (block: CalendarBlock) => CalendarBlock) {
    mutateBlocks((current) => current.map((block) => (block.client_id === clientId ? updater(block) : block)));
  }

  /** Blocks without the drag in progress: a half-finished position is never saved. */
  function settledBlocks() {
    const gesture = gestureRef.current;
    const originals = gesture?.kind === "edge" ? gesture.day : gesture?.kind === "block" ? [gesture.original] : [];
    if (!originals.length) return blocksRef.current;
    const byId = new Map(originals.map((block) => [block.client_id, block]));
    return blocksRef.current.map((block) => byId.get(block.client_id) ?? block);
  }

  /** Every change by the user goes through here: it is saved and can be undone. */
  function commit(next: CalendarBlock[], from = blocksRef.current, tag?: string) {
    const was = new Map(from.map((block) => [block.client_id, block]));
    const is = new Map(next.map((block) => [block.client_id, block]));
    const same = (a: CalendarBlock, b?: CalendarBlock) => Boolean(b) && a.activity_date === b!.activity_date && sameBlocks([normalize(a)], [normalize(b!)]);
    const before = from.filter((block) => !same(block, is.get(block.client_id)));
    const after = next.filter((block) => !same(block, was.get(block.client_id)));
    replaceBlocks(next);
    if (!before.length && !after.length) return;
    markDatesDirty(...new Set([...before, ...after].map((block) => block.activity_date)));
    setUndoSteps((steps) => tag && steps.at(-1)?.tag === tag
      ? steps
      : [...steps.slice(-49), { before, ids: [...before, ...after].map((block) => block.client_id), popup, tag }]);
    setNotice(null);
  }

  function undo() {
    const step = undoSteps.at(-1);
    if (!step) return;
    const next = [...blocksRef.current.filter((block) => !step.ids.includes(block.client_id)), ...step.before];
    const dates = new Set([...step.before, ...blocksRef.current.filter((block) => step.ids.includes(block.client_id))].map((block) => block.activity_date));
    if ([...dates].some((date) => !fits(byDate(next, date)))) {
      setNotice({ text: TOO_MANY, error: true });
      return;
    }
    replaceBlocks(next);
    if (dates.size) markDatesDirty(...dates);
    setUndoSteps((steps) => steps.slice(0, -1));
    setNotice(null);
    setRevision((value) => value + 1);
    // A closed popup stays closed; an open one returns to what it showed before the step.
    const back = popup && (step.popup ?? popup);
    if (back?.mode === "edit" && !next.some((block) => block.client_id === back.id)) setPopup(null);
    else setPopup(back);
  }

  function serializeDate(date: string): SavePayloadDay {
    return {
      activity_date: date,
      blocks: settledBlocks()
        .filter((block) => block.activity_date === date)
        .sort((a, b) => a.start_minute - b.start_minute || a.end_minute - b.end_minute)
        .map(normalize),
    };
  }

  /** Brings in what another device saved for this day since we last read it. */
  function applyServerDay(date: string, rows: TimeBlock[]) {
    const server = rows.map(normalize);
    const attempt = attemptsRef.current[date];
    const base = attempt && sameBlocks(attempt, server) ? server : serverDaysRef.current[date] ?? [];
    const local = settledBlocks()
      .filter((block) => block.activity_date === date)
      .map((block) => ({ ...normalize(block), client_id: block.client_id }));
    const { kept, incoming } = mergeDay(base, server, local);
    if (incoming.length || kept.length !== local.length) {
      if (!fits([...kept, ...incoming])) {
        throw new ConflictError(`${shortDate(date)} berubah di perangkat lain. Muat ulang`);
      }
      const keptIds = new Set(kept.map((block) => block.client_id));
      const localIds = new Set(local.map((block) => block.client_id));
      mutateBlocks((current) => [
        ...current.filter((block) => !localIds.has(block.client_id) || keptIds.has(block.client_id)),
        ...hydrateBlocks(incoming.map((block) => ({ ...block, activity_date: date, source: "manual" }))),
      ]);
    }
    serverDaysRef.current[date] = server;
  }

  async function saveDirtyDays() {
    const dates = [...dirtyDatesRef.current];
    if (!dates.length) return true;
    setSaving(true);
    try {
      // shortcut: read-then-write leaves a gap of milliseconds between two devices, move the merge into save_timeline_days if both are edited at once
      const rows = await fetchDays(dates);
      for (const date of dates) applyServerDay(date, byDate(rows, date));
      const versions = { ...dateVersionsRef.current };
      const payload = dates.map(serializeDate);
      for (const day of payload) attemptsRef.current[day.activity_date] = day.blocks;
      await postDays(payload);
      for (const day of payload) {
        serverDaysRef.current[day.activity_date] = day.blocks;
        delete attemptsRef.current[day.activity_date];
      }
      replaceDirty(new Set([...dirtyDatesRef.current].filter((date) => !dates.includes(date) || dateVersionsRef.current[date] !== versions[date])));
      setFailure(null);
      return true;
    } catch (error) {
      setFailure(toFailure(error));
      return false;
    } finally {
      setSaving(false);
    }
  }

  function queueSave() {
    saveChain.current = saveChain.current.then(saveDirtyDays);
    return saveChain.current;
  }

  function refreshWeek() {
    saveChain.current = saveChain.current.then(async () => {
      try {
        const rows = await fetchDays(weekDates);
        for (const date of weekDates) applyServerDay(date, byDate(rows, date));
      } catch {
        // A background refresh may fail silently: the next save reads the server again.
      }
      return true;
    });
  }

  const onSaveTimer = useEffectEvent(() => void queueSave());

  useEffect(() => {
    if (!dirtyDates.size || loading || failure?.reload) return;
    const timer = window.setTimeout(onSaveTimer, failure ? RETRY_DELAY_MS : SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [blocks, dirtyDates, loading, failure]);

  const onWindowState = useEffectEvent((event: Event) => {
    const dirty = dirtyDatesRef.current.size > 0;
    if (event.type === "beforeunload") {
      if (dirty && failure) event.preventDefault();
    } else if (event.type === "pagehide") {
      // Days we never read are left out: saving them blind would erase what the server holds.
      const days = [...dirtyDatesRef.current].filter((date) => serverDaysRef.current[date]).map(serializeDate);
      if (!days.length || failure?.reload) return;
      for (const day of days) attemptsRef.current[day.activity_date] = day.blocks;
      void postDays(days, true).catch(() => undefined);
    } else if (dirty) {
      if (!failure?.reload) void queueSave();
    } else if (document.visibilityState === "visible") {
      refreshWeek();
    }
  });

  useEffect(() => {
    const handle = (event: Event) => onWindowState(event);
    const types = ["beforeunload", "pagehide", "online"];
    types.forEach((type) => window.addEventListener(type, handle));
    document.addEventListener("visibilitychange", handle);
    return () => {
      types.forEach((type) => window.removeEventListener(type, handle));
      document.removeEventListener("visibilitychange", handle);
      // The browser's back button leaves without the flush that the menu does.
      handle(new Event("pagehide"));
    };
  }, []);

  const onNavigate = useEffectEvent(async (href: string) => {
    if (await queueSave()) {
      if (backGuardRef.current) router.replace(href);
      else router.push(href);
      return;
    }
    window.dispatchEvent(new Event("focus-ledger:navigation-cancelled"));
    setNotice({ text: "Perubahan terakhir belum tersimpan.", error: true });
  });

  useEffect(() => {
    const navigate = (event: Event) => {
      const href = (event as CustomEvent<{ href?: string }>).detail?.href;
      if (href) void onNavigate(href);
    };
    window.addEventListener("focus-ledger:timeline-navigate", navigate);
    return () => window.removeEventListener("focus-ledger:timeline-navigate", navigate);
  }, []);

  async function loadWeek(anchorDate: string) {
    const start = sundayWeekRange(anchorDate).start;
    const dates = Array.from({ length: 7 }, (_, index) => shiftDateKey(start, index));
    setLoading(true);
    try {
      const rows = await fetchDays(dates);
      // Edits made while the week was loading still belong to the old week.
      if (!failure?.reload && !(await queueSave())) return false;
      setRangeStart(start);
      replaceBlocks(hydrateBlocks(rows));
      serverDaysRef.current = Object.fromEntries(dates.map((date) => [date, byDate(rows, date).map(normalize)]));
      attemptsRef.current = {};
      replaceDirty(new Set());
      setFailure(null);
      setUndoSteps([]);
      return true;
    } catch (error) {
      setNotice({ text: toFailure(error).label === "Menunggu koneksi" ? "Tidak ada koneksi." : "Data gagal dimuat.", error: true });
      return false;
    } finally {
      setLoading(false);
    }
  }

  async function goToDate(date: string) {
    if (!date || loading) return;
    setPopup(null);
    if (sundayWeekRange(date).start !== rangeStart) {
      if (!(await queueSave())) {
        setNotice({ text: "Perubahan terakhir belum tersimpan.", error: true });
        return;
      }
      if (!(await loadWeek(date))) return;
    }
    setSelectedDate(date);
  }

  function shiftVisible(direction: -1 | 1) {
    return goToDate(shiftDateKey(selectedDate, direction * (viewMode === "day" ? 1 : 7)));
  }

  function dateFromPointer(clientX: number) {
    const grid = timelineGridRef.current;
    if (!grid) return selectedDate;
    if (viewMode === "day") return selectedDate;
    const rect = grid.getBoundingClientRect();
    const width = rect.width / 7;
    const index = Math.max(0, Math.min(6, Math.floor((clientX - rect.left) / width)));
    return visibleDates[index] ?? selectedDate;
  }

  function closePopup() {
    const date = editing?.activity_date;
    // Steps that only adjusted an unsaved activity mean nothing once it is gone.
    setUndoSteps((steps) => steps.filter((step) => step.ids.length));
    setPopup(null);
    if (popupRef.current?.contains(document.activeElement) && openerRef.current instanceof HTMLElement && openerRef.current.isConnected) {
      openerRef.current.focus({ preventScroll: true });
    }
    if (date && date !== selectedDate) void goToDate(date);
  }

  const dayBlocksOf = (date: string, exceptId?: string) =>
    blocksRef.current.filter((block) => block.activity_date === date && block.client_id !== exceptId);

  /** Which of a day's overlapping activities are drawn beside the others. */
  const sidesOf = (day: CalendarBlock[]) =>
    sideBlocks(day, (block) => categoryMap.get(block.category_id)?.classification === "distraction");

  /** The current time rounded down to a slot, for today only. */
  const nowOn = (date: string) => (date === todayKey ? Math.floor(currentMinute / SNAP) * SNAP : undefined);

  function openDraft(date: string, minute: number) {
    const place = draftAt(dayBlocksOf(date), minute);
    if (!place) return;
    setNotice(null);
    setSelectedDate(date);
    setPopup({ mode: "new", draft: { date, end: null, ...place } });
  }

  function openBlock(block: CalendarBlock) {
    setNotice(null);
    setSelectedDate(block.activity_date);
    setPopup({ mode: "edit", id: block.client_id });
  }

  /** The button and keyboard way in: the first empty time after the last activity. */
  function openNext() {
    const day = dayBlocksOf(selectedDate);
    const free = nextFree(day, Math.max(0, ...day.map((block) => block.end_minute)));
    if (free === null) setNotice({ text: "Hari ini sudah penuh." });
    else openDraft(selectedDate, free);
  }

  function adjustDraft(next: Draft, from = popup) {
    setUndoSteps((steps) => [...steps.slice(-49), { before: [], ids: [], popup: from }]);
    setPopup({ mode: "new", draft: next });
  }

  function resizeEditing(edge: "start" | "end", minute: number) {
    if (!editing) return;
    const day = dayBlocksOf(editing.activity_date);
    const resized = new Map(resizeEdge(day, editing, edge, minute, sidesOf(day)).map((block) => [block.client_id, block]));
    commit(blocksRef.current.map((block) => resized.get(block.client_id) ?? block));
  }

  /** A draft may run over other activities; it is then their second one. */
  function moveDraftEdge(from: Draft, edge: "start" | "end", minute: number): Draft {
    const end = draftEnd(from);
    // Without a chosen end the length still follows the category, so only the start moves.
    if (edge === "start" && from.end === null && minute >= from.from && minute <= from.to - SNAP) return { ...from, start: minute };
    const start = edge === "start" ? Math.min(end - SNAP, minute) : from.start;
    const stop = edge === "end" ? Math.max(from.start + SNAP, minute) : end;
    const place = placeDraft(dayBlocksOf(from.date), from.start, start, stop);
    return place ? { ...from, ...place } : from;
  }

  /** The neighbour's edge holds a drag back a little. */
  function heldBack(minute: number, room: { from: number; to: number }) {
    const slack = Math.max(SNAP, HOLD_BACK_PX / hourRef.current * 60);
    if (minute > room.to && minute < room.to + slack) return room.to;
    if (minute < room.from && minute > room.from - slack) return room.from;
    return minute;
  }

  function step(edge: "start" | "end", delta: number) {
    if (editing) resizeEditing(edge, (edge === "start" ? editing.start_minute : editing.end_minute) + delta);
    else if (draft) adjustDraft(moveDraftEdge(draft, edge, (edge === "start" ? draft.start : draftEnd(draft)) + delta));
  }

  function setLength(minutes: number | null) {
    if (editing && minutes !== null) resizeEditing("end", editing.start_minute + minutes);
    else if (draft && (minutes !== null || !draft.over)) adjustDraft({ ...draft, end: minutes === null ? null : Math.min(draft.to, draft.start + minutes) });
  }

  function chooseCategory(id: string) {
    const name = categoryMap.get(id)?.name ?? null;
    if (editing) {
      // A title that only repeats the category follows the category.
      const follows = !editing.title || editing.title === categoryMap.get(editing.category_id)?.name;
      const changed = { ...editing, category_id: id, title: follows ? name : editing.title };
      commit(blocksRef.current.map((block) => (block.client_id === editing.client_id ? changed : block)));
      return;
    }
    if (!draft) return;
    const block: CalendarBlock = {
      client_id: makeClientId(),
      activity_date: draft.date,
      start_minute: draft.start,
      end_minute: draftEnd(draft, habits[id]?.minutes),
      category_id: id,
      title: name,
      note: null,
      source: "manual",
    };
    if (!canPlace(block, blocksRef.current)) {
      setNotice({ text: TOO_MANY, error: true });
      return;
    }
    commit([...blocksRef.current, block]);
    if (draft.stay) return setPopup({ mode: "edit", id: block.client_id });
    const day = dayBlocksOf(draft.date);
    const free = nextFree(day, block.end_minute);
    const room = free === null ? null : roomAt(day, free);
    if (free === null || !room) {
      setPopup(null);
      setNotice({ text: "Hari ini lengkap, 24 jam", undoable: true });
    } else {
      setPopup({ mode: "new", draft: { date: draft.date, start: free, end: null, ...room } });
    }
  }

  async function copyPreviousDay() {
    const target = selectedDate;
    const source = shiftDateKey(target, -1);
    setLoading(true);
    try {
      const rows = serverDaysRef.current[source] ? dayBlocksOf(source) : await fetchDays([source]);
      if (!rows.length) {
        setNotice({ text: "Hari sebelumnya belum dicatat." });
        return;
      }
      const copies: CalendarBlock[] = rows.map((row) => ({
        ...normalize(row),
        activity_date: target,
        client_id: makeClientId(),
        source: "manual",
      }));
      commit([...blocksRef.current, ...copies]);
      setNotice({ text: `${copies.length} aktivitas disalin`, undoable: true });
    } catch {
      setNotice({ text: "Hari sebelumnya gagal dimuat.", error: true });
    } finally {
      setLoading(false);
    }
  }

  function clearHold() {
    if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = null;
  }

  /** The activity under a pointer. Thin ones are hard to hit by finger, so close counts. */
  function blockUnder(event: ReactPointerEvent<HTMLElement>, date: string, minute: number) {
    // Browsers move a touch to the nearest button, which would make a thin gap impossible to tap.
    const element = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-block]");
    const hit = element ? blocksRef.current.find((block) => block.client_id === element.dataset.block) : undefined;
    if (event.pointerType === "mouse" || (element && element.offsetHeight >= EASY_TAP_PX)) return hit;
    const perPixel = 60 / hourRef.current;
    const centre = (block: CalendarBlock) => Math.abs((block.start_minute + block.end_minute) / 2 - minute);
    const near = dayBlocksOf(date)
      .filter((block) => (block.end_minute - block.start_minute) / perPixel < EASY_TAP_PX
        && minute > block.start_minute - TAP_MARGIN_PX * perPixel && minute < block.end_minute + TAP_MARGIN_PX * perPixel)
      .sort((a, b) => centre(a) - centre(b))[0];
    return hit ?? near;
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const grid = timelineGridRef.current;
    if (!grid || event.button !== 0 || loading || gestureRef.current) return;
    if (event.target instanceof Element && event.target.closest("button")) return;
    const date = dateFromPointer(event.clientX);
    const minute = Math.max(0, Math.min(1439, minuteAt(event.clientY, grid)));
    const touch = event.pointerType !== "mouse";
    const base = { pointerId: event.pointerId, touch, date, startX: event.clientX, startY: event.clientY, y: event.clientY, moved: false };
    const handle = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-edge]") : null;
    grid.setPointerCapture(event.pointerId);

    if (handle) {
      const edge = handle.dataset.edge as "start" | "end";
      if (handle.dataset.of === "draft" && draft) {
        gestureRef.current = { ...base, kind: "draft-edge", edge, before: draft, latest: draft, popup };
        requestAnimationFrame(glide);
        return;
      }
      const target = blocksRef.current.find((block) => block.client_id === handle.dataset.of);
      if (target) {
        gestureRef.current = { ...base, kind: "edge", edge, id: target.client_id, day: dayBlocksOf(target.activity_date) };
        requestAnimationFrame(glide);
        return;
      }
    }

    const block = blockUnder(event, date, minute);
    const anchor = Math.floor(minute / SNAP) * SNAP;
    if (!block) {
      gestureRef.current = { ...base, kind: "empty", anchor, room: roomAt(dayBlocksOf(date), minute) };
      return;
    }
    const gesture: Gesture = { ...base, kind: "block", anchor, original: block, moving: false };
    gestureRef.current = gesture;
    if (touch && !zoomed && !scrolls) {
      clearHold();
      holdTimerRef.current = window.setTimeout(() => {
        if (gestureRef.current !== gesture || gesture.moved) return;
        gesture.moving = true;
        setNotice({ text: "Geser untuk memindahkan" });
        navigator.vibrate?.(15);
      }, HOLD_MS);
    }
  }

  function dragEdge() {
    const gesture = gestureRef.current;
    const grid = timelineGridRef.current;
    if (!grid || !gesture) return;
    const raw = minuteAt(gesture.y, grid);
    const minute = snapMinute(raw);
    if (gesture.kind === "draft-edge") {
      const from = { ...gesture.before, end: draftEnd(gesture.before) };
      gesture.latest = moveDraftEdge(from, gesture.edge, from.over ? minute : snapMinute(heldBack(raw, from)));
      setPopup({ mode: "new", draft: gesture.latest });
    } else if (gesture.kind === "edge") {
      const target = gesture.day.find((block) => block.client_id === gesture.id);
      if (!target) return;
      const resized = new Map(resizeEdge(gesture.day, target, gesture.edge, minute, sidesOf(gesture.day)).map((block) => [block.client_id, block]));
      mutateBlocks((current) => current.map((block) => resized.get(block.client_id) ?? block));
    }
  }

  /** Near an edge of the visible part the calendar keeps moving, so a long activity takes one drag. */
  function glide() {
    const gesture = gestureRef.current;
    const scroller = scrollRef.current;
    if (!scroller || (gesture?.kind !== "edge" && gesture?.kind !== "draft-edge")) return;
    if (gesture.moved && (zoomed || scrolls)) {
      const box = scroller.getBoundingClientRect();
      const top = box.top + (weekHeaderRef.current?.offsetHeight ?? 0);
      const bottom = compact && popupRef.current ? Math.min(box.bottom, popupRef.current.getBoundingClientRect().top) : box.bottom;
      const margin = Math.min(28, (bottom - top) * 0.1);
      const before = scroller.scrollTop;
      if (gesture.y < top + margin && gesture.y < gesture.startY) scroller.scrollTop -= 3.5;
      else if (gesture.y > bottom - margin && gesture.y > gesture.startY) scroller.scrollTop += 3.5;
      if (scroller.scrollTop !== before) dragEdge();
    }
    requestAnimationFrame(glide);
  }

  /** Marks out a new activity from where the finger or mouse went down. */
  function sweepTo(gesture: Extract<Gesture, { kind: "empty" }>, minute: number) {
    const held = gesture.room ? heldBack(minute, gesture.room) : minute;
    const place = placeDraft(
      dayBlocksOf(gesture.date),
      gesture.anchor,
      Math.min(gesture.anchor, Math.floor(held / SNAP) * SNAP),
      Math.max(gesture.anchor + SNAP, Math.ceil(held / SNAP) * SNAP),
    );
    if (!place) return setNotice({ text: TOO_MANY, error: true });
    gesture.swept = { date: gesture.date, start: place.start, end: place.end, over: place.over };
    setSweep(gesture.swept);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const gesture = gestureRef.current;
    const grid = timelineGridRef.current;
    if (!gesture || !grid || event.pointerId !== gesture.pointerId) return;
    gesture.y = event.clientY;
    const deltaY = event.clientY - gesture.startY;
    if (!gesture.moved && Math.hypot(event.clientX - gesture.startX, deltaY) <= (gesture.touch ? DRAG_THRESHOLD : 4)) return;
    gesture.moved = true;

    if (gesture.kind === "edge" || gesture.kind === "draft-edge") {
      dragEdge();
    } else if (gesture.kind === "empty") {
      // Zoomed in, a finger on empty space scrolls instead.
      if (gesture.touch && (zoomed || scrolls)) return;
      sweepTo(gesture, minuteAt(event.clientY, grid));
    } else {
      if (gesture.touch && !gesture.moving) {
        // A finger that moves straight away marks a second activity; holding first moves this one.
        clearHold();
        if (zoomed || scrolls) return;
        const { pointerId, touch, date, startX, startY, y, moved, anchor } = gesture;
        const marking = { pointerId, touch, date, startX, startY, y, moved, kind: "empty" as const, anchor, room: null };
        gestureRef.current = marking;
        return sweepTo(marking, minuteAt(event.clientY, grid));
      }
      gesture.moving = true;
      const { original } = gesture;
      const duration = original.end_minute - original.start_minute;
      const start = clampBlockStart(original.start_minute + snapDelta(deltaY / hourRef.current * 60), duration);
      const date = dateFromPointer(event.clientX);
      updateBlock(original.client_id, (block) => ({ ...block, activity_date: date, start_minute: start, end_minute: start + duration }));
    }
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const gesture = gestureRef.current;
    const grid = timelineGridRef.current;
    if (!gesture || !grid || event.pointerId !== gesture.pointerId) return;
    clearHold();
    const before = settledBlocks();
    gestureRef.current = null;

    if (gesture.kind === "edge") {
      commit(blocksRef.current, before);
      setRevision((value) => value + 1);
    } else if (gesture.kind === "draft-edge") {
      if (gesture.moved) adjustDraft(gesture.latest, gesture.popup);
      setRevision((value) => value + 1);
    } else if (gesture.kind === "empty") {
      setSweep(null);
      const { swept } = gesture;
      const place = swept && placeDraft(dayBlocksOf(swept.date), swept.start, swept.start, swept.end);
      if (place) {
        setNotice(null);
        setSelectedDate(gesture.date);
        setPopup({ mode: "new", draft: { date: gesture.date, ...place, stay: !gesture.room } });
      } else if (!gesture.moved) {
        const minute = minuteAt(gesture.startY, grid);
        const inDraft = subject && draft && subject.date === gesture.date && minute >= subject.start && minute < subject.end;
        if (!inDraft) openDraft(gesture.date, Math.max(0, Math.min(1439, minute)));
      }
    } else if (!gesture.moving) {
      if (!gesture.moved) openBlock(gesture.original);
    } else {
      setNotice(null);
      const current = blocksRef.current.find((block) => block.client_id === gesture.original.client_id);
      if (!current) return;
      if (!canPlace(current, blocksRef.current)) {
        replaceBlocks(before);
        setNotice({ text: TOO_MANY, error: true });
        return;
      }
      commit(blocksRef.current, before);
      setSelectedDate(current.activity_date);
      setRevision((value) => value + 1);
    }
  }

  function handlePointerCancel(event: ReactPointerEvent<HTMLDivElement>) {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    clearHold();
    const before = settledBlocks();
    gestureRef.current = null;
    setSweep(null);
    if (gesture.kind === "draft-edge") setPopup(gesture.popup);
    else replaceBlocks(before);
  }

  function applyEdit(next: TimeBlock) {
    if (!editing) return null;
    const candidate: CalendarBlock = { ...editing, ...next };
    if (!canPlace(candidate, blocksRef.current)) return TOO_MANY;
    const timed = candidate.start_minute !== editing.start_minute || candidate.end_minute !== editing.end_minute || candidate.activity_date !== editing.activity_date;
    commit(
      blocksRef.current.map((block) => (block.client_id === candidate.client_id ? candidate : block)),
      undefined,
      timed ? undefined : `text:${candidate.client_id}`,
    );
    return null;
  }

  /** An activity past midnight is stored as two blocks, one per day. */
  function continueTomorrow(next: TimeBlock, endMinute: number) {
    if (!editing) return null;
    const tonight: CalendarBlock = { ...editing, ...next, end_minute: 1440 };
    const tomorrow: CalendarBlock = {
      ...tonight,
      id: undefined,
      client_id: makeClientId(),
      activity_date: shiftDateKey(tonight.activity_date, 1),
      start_minute: 0,
      end_minute: endMinute,
    };
    if (!canPlace(tonight, blocksRef.current) || !canPlace(tomorrow, blocksRef.current)) return TOO_MANY;
    commit([...blocksRef.current.map((block) => (block.client_id === tonight.client_id ? tonight : block)), tomorrow]);
    closePopup();
    setNotice({ text: `Lanjut sampai ${minuteLabel(endMinute)} besok`, undoable: true });
    return null;
  }

  function deleteEditing() {
    if (!editing) return;
    commit(blocksRef.current.filter((block) => block.client_id !== editing.client_id));
    closePopup();
    setNotice({ text: `${editing.title || "Aktivitas"} dihapus`, undoable: true });
  }

  function splitEditing() {
    if (!editing) return;
    const middle = editing.start_minute + Math.round((editing.end_minute - editing.start_minute) / 2 / SNAP) * SNAP;
    const second: CalendarBlock = { ...editing, id: undefined, client_id: makeClientId(), start_minute: middle };
    commit([...blocksRef.current.map((block) => (block.client_id === editing.client_id ? { ...block, end_minute: middle } : block)), second]);
    setPopup({ mode: "edit", id: second.client_id });
  }

  function duplicateEditing() {
    if (!editing) return null;
    const duration = editing.end_minute - editing.start_minute;
    const start = clampBlockStart(editing.end_minute, duration);
    const copy: CalendarBlock = {
      ...editing,
      id: undefined,
      client_id: makeClientId(),
      start_minute: start,
      end_minute: start + duration,
    };
    if (!canPlace(copy, blocksRef.current)) return "Tidak ada ruang setelah aktivitas ini.";
    commit([...blocksRef.current, copy]);
    setPopup({ mode: "edit", id: copy.client_id });
    return null;
  }

  /** Room for a second activity during this one: its second half, else its first free slot. */
  function alongsideOf(block: CalendarBlock) {
    const { activity_date: date, start_minute: start, end_minute: end } = block;
    const middle = start + Math.round((end - start) / 2 / SNAP) * SNAP;
    const day = blocks.filter((other) => other.activity_date === date);
    const slots = [middle < end ? middle : start, ...Array.from({ length: (end - start) / SNAP }, (_, index) => start + index * SNAP)];
    const slot = slots.find((minute) => sharedRoomAt(day, minute));
    const place = slot === undefined ? null : placeDraft(day, slot, slot, end);
    return place && { date, ...place, stay: true };
  }

  const alongside = editing && alongsideOf(editing);

  function addAlongside() {
    if (alongside) setPopup({ mode: "new", draft: alongside });
  }

  // Shorter on a phone, also without the weekday below: otherwise the buttons move to a second row.
  const headerYear = selectedDate.slice(0, 4) === todayKey.slice(0, 4) ? undefined : compact ? "2-digit" : "numeric";
  const headerLabel =
    viewMode === "week"
      ? `${shortDate(rangeStart, rangeStart.slice(0, 7) === rangeEnd.slice(0, 7) ? { month: undefined } : {})} – ${shortDate(rangeEnd, { year: headerYear })}`
      : shortDate(selectedDate, { weekday: compact && headerYear ? undefined : "short", year: headerYear });
  const dayIsEmpty = !loading && !open && !sweep && !blocks.some((block) => block.activity_date === selectedDate);
  const navButton = "grid size-11 shrink-0 place-items-center rounded-lg border border-border hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 sm:size-9";
  const gutter = `${compact ? 48 : 64}px`;
  const docked = open && !compact && viewMode === "day";
  const popupPlace = compact
    ? "fixed inset-x-0 bottom-0 z-50 flex max-h-[72svh] rounded-t-2xl shadow-[0_-10px_34px_rgb(0_0_0/0.2)] sheet-in"
    : docked
      ? "absolute right-2 top-2 z-50 flex max-h-[calc(100%-1rem)] w-[340px] rounded-2xl shadow-sm"
      : "fixed z-50 flex max-h-[calc(100svh-1rem)] w-[340px] rounded-2xl shadow-2xl";

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden">
      <h1 className="sr-only">Timeline</h1>
      <div className="shrink-0 border-b border-border bg-card px-2 py-1.5 sm:px-4 sm:py-3">
        <div className="flex flex-wrap items-center gap-1 sm:gap-2">
          <button type="button" onClick={() => void shiftVisible(-1)} disabled={loading} className={navButton} aria-label={viewMode === "week" ? "Minggu sebelumnya" : "Hari sebelumnya"}><ChevronLeft className="size-4" /></button>
          <div className="relative rounded-lg focus-within:outline-2 focus-within:outline-primary hover:bg-muted">
            <span aria-hidden="true" className="flex min-h-11 items-center px-1.5 text-sm font-semibold sm:min-h-9 sm:text-base">{headerLabel}</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(event) => void goToDate(event.target.value)}
              onClick={(event) => event.currentTarget.showPicker?.()}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
              aria-label="Pilih tanggal"
            />
          </div>
          <button type="button" onClick={() => void shiftVisible(1)} disabled={loading} className={navButton} aria-label={viewMode === "week" ? "Minggu berikutnya" : "Hari berikutnya"}><ChevronRight className="size-4" /></button>

          <div className="ml-auto flex items-center gap-2">
            <span role="status" className="text-xs font-medium">
              {failure ? (
                <button type="button" onClick={() => void (failure.reload ? loadWeek(rangeStart) : queueSave())} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-amber-500/10 px-2.5 text-amber-800 focus-visible:outline-2 focus-visible:outline-primary dark:text-amber-300 sm:min-h-9"><CloudOff className="size-4" aria-hidden="true" /> {failure.label}</button>
              ) : loading || saving || dirtyDates.size ? (
                <span className="inline-flex items-center gap-1.5 text-muted-foreground"><Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /><span className="sr-only sm:not-sr-only">{loading ? "Memuat" : "Menyimpan"}</span></span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300"><Check className="size-4" aria-hidden="true" /><span className="sr-only sm:not-sr-only">Tersimpan</span></span>
              )}
            </span>
            {selectedDate !== todayKey ? <button type="button" onClick={() => void goToDate(todayKey)} disabled={loading} className="min-h-11 rounded-lg px-2 text-xs font-semibold text-emerald-700 hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 dark:text-emerald-300 sm:min-h-9">Hari ini</button> : null}
            <button type="button" onClick={openNext} disabled={loading} className="sr-only items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-semibold hover:bg-muted focus-visible:not-sr-only focus-visible:inline-flex focus-visible:min-h-11 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 sm:not-sr-only sm:inline-flex sm:min-h-9 sm:px-3"><Plus className="size-4" aria-hidden="true" /> Isi</button>
            <button type="button" onClick={() => setView(viewMode === "week" ? "day" : "week")} aria-label={viewMode === "week" ? "Tampilan hari" : "Tampilan minggu"} className="grid size-11 place-items-center rounded-lg border border-border hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary sm:hidden">{viewMode === "week" ? <Clock3 className="size-4" aria-hidden="true" /> : <CalendarDays className="size-4" aria-hidden="true" />}</button>
            <div role="group" aria-label="Tampilan" className="hidden rounded-lg border border-border bg-muted/50 p-1 sm:inline-flex">
              {([["week", "Minggu", CalendarDays], ["day", "Hari", Clock3]] as const).map(([mode, label, Icon]) => (
                <button key={mode} type="button" aria-label={label} aria-pressed={viewMode === mode} onClick={() => setView(mode)} className={`inline-flex min-h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-primary ${viewMode === mode ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}><Icon className="size-3.5" aria-hidden="true" />{label}</button>
              ))}
            </div>
          </div>
        </div>

      </div>

      <div aria-live="polite" className={`pointer-events-none absolute inset-x-3 z-[70] flex justify-center ${zoomed ? "top-16" : "bottom-3"}`}>
        {notice ? (
          <div className={`pointer-events-auto flex min-h-11 items-center gap-3 rounded-lg border bg-card px-3.5 text-sm shadow-lg ${notice.error ? "border-rose-500/40 text-rose-700 dark:text-rose-300" : "border-border"}`}>
            {notice.text}
            {notice.undoable && undoSteps.length ? <button type="button" onClick={undo} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-emerald-700 focus-visible:outline-2 focus-visible:outline-primary dark:text-emerald-300"><Undo2 className="size-4" aria-hidden="true" /> Urungkan</button> : null}
          </div>
        ) : null}
      </div>

      <section className={`relative min-h-0 flex-1 overflow-hidden border-x border-b border-border bg-card ${docked ? "pr-[356px]" : ""}`}>
        <div ref={scrollRef} className="h-full overflow-auto overscroll-contain" style={{ WebkitOverflowScrolling: "touch" }}>
          <div className={viewMode === "week" ? "min-w-[980px]" : "min-w-0"}>
            {viewMode === "week" ? (
              <div
                ref={weekHeaderRef}
                className="sticky top-0 z-40 grid border-b border-border bg-card/95 backdrop-blur"
                style={{ gridTemplateColumns: `${gutter} repeat(7, minmax(0, 1fr))` }}
              >
                <div className="border-r border-border px-2 py-3 text-center font-mono text-[10px] text-muted-foreground">{timeZoneLabel(timezone)}</div>
                {visibleDates.map((date) => {
                  const active = date === selectedDate;
                  const today = date === todayKey;
                  return (
                    <button
                      type="button"
                      key={date}
                      onClick={() => setSelectedDate(date)}
                      className={`border-r border-border px-2 py-1.5 text-center transition-colors last:border-r-0 ${active ? "bg-primary/5" : "hover:bg-muted/60"}`}
                    >
                      <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                        {shortDate(date, { weekday: "short", day: undefined, month: undefined })}
                      </div>
                      <div className={`mx-auto mt-0.5 grid size-8 place-items-center rounded-full text-base font-medium ${today ? "bg-primary text-primary-foreground" : ""}`}>
                        {Number(date.slice(-2))}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : null}

            <div ref={contentRef} className="grid" style={{ paddingTop: PAD, gridTemplateColumns: `${gutter} minmax(0, 1fr)` }}>
              <div className="relative border-r border-border" style={{ height: at(1440) }}>
                {Array.from({ length: 25 }, (_, index) => index).filter((index) => hour >= 24 || index % 2 === 0).map((index) => (
                  <div
                    key={index}
                    className="absolute right-2 -translate-y-1/2 font-mono text-[11px] leading-none tabular-nums text-muted-foreground"
                    style={{ top: at(index * 60) }}
                  >
                    {minuteLabel(index * 60)}
                  </div>
                ))}
              </div>

              <div
                ref={timelineGridRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
                className="relative grid cursor-pointer select-none [-webkit-touch-callout:none]"
                style={{
                  height: at(1440),
                  gridTemplateColumns: `repeat(${visibleDates.length}, minmax(0, 1fr))`,
                  touchAction: zoomed || scrolls ? "pan-x pan-y" : viewMode === "week" ? "pan-x" : "none",
                }}
              >
                {Array.from({ length: 25 }, (_, index) => (
                  <div
                    key={index}
                    className={`pointer-events-none absolute inset-x-0 border-t ${hour < 24 && index % 2 ? "border-border/40" : "border-border/80"}`}
                    style={{ top: at(index * 60) }}
                  />
                ))}

                {visibleDates.map((date) => {
                  const dayBlocks = visibleBlocks.filter((block) => block.activity_date === date);
                  const sides = sidesOf(dayBlocks);
                  const ghost = sweep?.date === date ? sweep : draft && subject?.date === date ? { ...subject, over: draft.over } : null;
                  const aside = editing ? sides.has(editing) : draft?.over;
                  return (
                    <div
                      key={date}
                      data-day={date}
                      className={`relative border-r border-border/80 last:border-r-0 ${viewMode === "week" && selectedDate === date ? "bg-primary/[0.03]" : ""}`}
                    >
                      {date === todayKey ? (
                        <div className="pointer-events-none absolute inset-x-0 z-30 flex items-center" style={{ top: at(currentMinute) }}>
                          <span className="-ml-1 size-2.5 -translate-y-1/2 rounded-full bg-rose-500" />
                          <span className="h-px flex-1 -translate-y-1/2 bg-rose-500" />
                        </div>
                      ) : null}

                      {date === selectedDate && dayIsEmpty ? (
                        <div className="pointer-events-none absolute inset-x-1 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-2 text-center">
                          <span className="rounded bg-card px-2 text-sm text-muted-foreground">Ketuk untuk mengisi</span>
                          <button type="button" onClick={() => void copyPreviousDay()} className="pointer-events-auto inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg border border-border bg-card px-3 text-xs font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"><Copy className="size-3.5 shrink-0" aria-hidden="true" /> Salin kemarin</button>
                        </div>
                      ) : null}

                      {gapsBetween(dayBlocks).map(({ from, to }) => (
                        <div key={`gap-${from}`} className="pointer-events-none absolute inset-x-[3px] grid place-items-center overflow-hidden rounded-md border border-dashed border-muted-foreground/50 text-[11px] leading-none text-muted-foreground" style={{ top: at(from, 1), height: at(to - from, -2) }}>
                          {(to - from) / 60 * hour >= 16 && !(ghost && ghost.start < to && ghost.end > from) ? `Kosong ${formatDuration(to - from)}` : null}
                        </div>
                      ))}

                      {dayBlocks.map((block) => {
                        const category = categoryMap.get(block.category_id);
                        const side = sides.has(block);
                        const height = (block.end_minute - block.start_minute) / 60 * hour - 2;
                        const color = category?.color ?? "#64748b";
                        const name = block.title || category?.name || "Aktivitas";
                        const time = `${minuteLabel(block.start_minute)}–${minuteLabel(block.end_minute)}`;
                        const selected = editing?.client_id === block.client_id;
                        const stacked = (side || viewMode === "week") && height >= 34;
                        // The label keeps clear of an activity drawn over its right half.
                        const labelEnd = block.start_minute + 24 / hour * 60;
                        const narrow = !side && dayBlocks.some((other) => sides.has(other) && other.start_minute < Math.min(labelEnd, block.end_minute) && other.end_minute > block.start_minute);
                        const text = height < 8.5 ? "text-[0px]" : height < 13 ? `grid content-center leading-none ${height < 11 ? "text-[9px]" : "text-[10px]"}` : height < 20 ? "text-[11px] leading-[12px]" : "text-xs leading-4 py-0.5";
                        return (
                          <div
                            key={block.client_id}
                            data-block={block.client_id}
                            onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openBlock(block); } }}
                            role="button"
                            tabIndex={0}
                            aria-label={`${name}, ${time}`}
                            className={`group absolute overflow-hidden rounded-md border border-black/10 px-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground dark:border-white/10 ${selected ? `${side ? "z-30" : "z-[11]"} outline-2 outline-offset-2 outline-foreground` : side ? "z-[15]" : "z-10"} ${text}`}
                            style={{
                              top: at(block.start_minute, 1),
                              height: at(block.end_minute - block.start_minute, -2),
                              left: side ? "55%" : "3px",
                              right: "3px",
                              ...(side ? { boxShadow: "0 0 0 2px var(--card)" } : {}),
                              ...(narrow ? { paddingRight: "47%" } : {}),
                              backgroundColor: color,
                              color: textColor(color),
                            }}
                            title={`${name} · ${time}`}
                          >
                            <div className={height < 13 ? "whitespace-nowrap" : "truncate"}><span className="font-semibold">{name}</span>{stacked || side ? null : <span className="ml-1.5 tabular-nums opacity-90">{time}</span>}</div>
                            {stacked && !(side && viewMode === "week") ? <div className="truncate text-[11px] leading-3 tabular-nums opacity-90">{time}</div> : null}
                            {height >= 74 && block.note ? <div className="mt-1 line-clamp-2 text-[11px] leading-3 opacity-80">{block.note}</div> : null}
                            {!compact && height >= 20 ? (["start", "end"] as const).map((edge) => (
                              <div key={edge} data-edge={edge} data-of={block.client_id} className={`absolute inset-x-1 h-1.5 cursor-ns-resize rounded-full bg-current opacity-0 pointer-coarse:hidden group-hover:opacity-70 ${edge === "start" ? "top-0" : "bottom-0"}`} />
                            )) : null}
                          </div>
                        );
                      })}

                      {ghost ? (
                        <div className={`pointer-events-none absolute right-[3px] z-20 overflow-hidden whitespace-nowrap rounded-md border-2 border-dashed px-1.5 text-xs font-semibold leading-4 tabular-nums text-emerald-950 dark:text-emerald-100 ${ghost.over ? "left-[55%]" : "left-[3px] bg-emerald-500/15"}`} style={{ borderColor: "var(--primary)", ...(ghost.over ? { backgroundColor: "color-mix(in srgb, var(--primary) 22%, var(--card))" } : {}), top: at(ghost.start), height: at(ghost.end - ghost.start) }}>
                          {(ghost.end - ghost.start) / 60 * hour < 18 ? null : ghost.over ? viewMode === "week" ? null : `${minuteLabel(ghost.start)}–${minuteLabel(ghost.end)}` : sweep || draft?.end != null ? `${minuteLabel(ghost.start)}–${minuteLabel(ghost.end)} · ${formatDuration(ghost.end - ghost.start)}` : `${minuteLabel(ghost.start)}–…`}
                        </div>
                      ) : null}

                      {subject?.date === date && !sweep ? (["start", "end"] as const).map((edge) => (
                        <div
                          key={edge}
                          data-edge={edge}
                          data-of={editing?.client_id ?? "draft"}
                          className={`absolute z-[35] grid h-[34px] -translate-x-1/2 -translate-y-1/2 cursor-ns-resize touch-none place-items-center ${viewMode === "week" ? "w-10" : "w-[70px]"}`}
                          style={{ top: at(edge === "start" ? subject.start : subject.end), left: aside ? (edge === "start" ? "90%" : "66%") : edge === "start" ? "65%" : "88%" }}
                        >
                          <span className={`h-3.5 rounded-full border-[3px] bg-foreground ${viewMode === "week" ? "w-8" : "w-[46px]"}`} style={{ borderColor: "var(--card)" }} />
                        </div>
                      )) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      {open ? (
        <TimelinePopup
          key={popupKey}
          ref={popupRef}
          className={popupPlace}
          draft={draft}
          block={editing}
          categories={initialCategories}
          habits={habits}
          now={draft ? nowOn(draft.date) : undefined}
          canUndo={undoSteps.length > 0}
          canAlongside={alongside !== null}
          revision={revision}
          onStep={step}
          onLength={setLength}
          onCategory={chooseCategory}
          onUndo={undo}
          onClose={closePopup}
          onDelete={deleteEditing}
          onSplit={splitEditing}
          onChange={applyEdit}
          onContinue={continueTomorrow}
          onDuplicate={duplicateEditing}
          onAlongside={addAlongside}
        />
      ) : null}
      </section>
    </div>
  );
}
