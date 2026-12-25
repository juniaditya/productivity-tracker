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
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import { TimelineBlockEditor } from "@/components/timeline-block-editor";
import {
  dateKeyInTimeZone,
  formatDateKey,
  shiftDateKey,
  sundayWeekRange,
} from "@/lib/date";
import { minuteLabel, textColor } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { type DayBlock, fits, gapAt, mergeDay, sameBlocks } from "@/lib/timeline";
import type { Category, TimeBlock } from "@/lib/types";

type ViewMode = "week" | "day";

type CalendarBlock = TimeBlock & {
  client_id: string;
};

type Interaction =
  | {
      type: "create";
      pointerId: number;
      blockId: string;
      anchorMinute: number;
      original: CalendarBlock;
      moved: boolean;
    }
  | {
      type: "move";
      pointerId: number;
      blockId: string;
      original: CalendarBlock;
      startClientX: number;
      startClientY: number;
      moved: boolean;
    }
  | {
      type: "resize-start" | "resize-end";
      pointerId: number;
      blockId: string;
      original: CalendarBlock;
      moved: boolean;
    };

type PendingMobileTouch = {
  pointerId: number;
  blockId: string;
  startClientX: number;
  startClientY: number;
  moved: boolean;
  longPressed: boolean;
};

type SavePayloadDay = {
  activity_date: string;
  blocks: DayBlock[];
};

/** `reload`: another device changed the same hours and both versions cannot stand together. */
type Failure = { label: string; reload?: boolean };

type Notice = { text: string; error?: boolean; undo?: () => void };

type Props = {
  initialDate: string;
  initialRangeStart: string;
  timezone: string;
  initialCategories: Category[];
  initialBlocks: TimeBlock[];
};

const HOUR_HEIGHT = 64;
const DAY_HEIGHT = HOUR_HEIGHT * 24;
const MINUTE_PX = HOUR_HEIGHT / 60;
const SNAP = 15;
const MIN_DURATION = 15;
const MOBILE_HOLD_MS = 420;
const MOBILE_SCROLL_THRESHOLD = 10;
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

function minutesFromPointer(clientY: number, grid: HTMLElement) {
  const rect = grid.getBoundingClientRect();
  return snapMinute((clientY - rect.top) / MINUTE_PX);
}

function overlaps(a: CalendarBlock, b: CalendarBlock) {
  return a.activity_date === b.activity_date && a.start_minute < b.end_minute && a.end_minute > b.start_minute;
}

function canPlace(candidate: CalendarBlock, blocks: CalendarBlock[]) {
  return fits([
    ...blocks.filter((block) => block.client_id !== candidate.client_id && block.activity_date === candidate.activity_date),
    candidate,
  ]);
}

function dayLayout(blocks: CalendarBlock[]) {
  const sorted = [...blocks].sort(
    (a, b) => a.start_minute - b.start_minute || a.end_minute - b.end_minute,
  );
  const laneEnd = [-1, -1];
  const layout = new Map<string, { lane: number; split: boolean }>();

  for (const block of sorted) {
    const lane = laneEnd[0] <= block.start_minute ? 0 : 1;
    laneEnd[lane] = block.end_minute;
    const split = sorted.some(
      (other) => other.client_id !== block.client_id && overlaps(block, other),
    );
    layout.set(block.client_id, { lane, split });
  }

  return layout;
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
}: Props) {
  const router = useRouter();
  const activeCategories = useMemo(
    () => initialCategories.filter((category) => category.is_active),
    [initialCategories],
  );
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
  const [selectedCategory, setSelectedCategory] = useState(activeCategories[0]?.id ?? "");
  const [editingId, setEditingId] = useState<string | null>(null);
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
  const interactionRef = useRef<Interaction | null>(null);
  const pendingMobileTouchRef = useRef<PendingMobileTouch | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const timelineGridRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [, setClockTick] = useState(0);
  const [isMobileInput, setIsMobileInput] = useState(false);
  const [armedBlockId, setArmedBlockId] = useState<string | null>(null);

  const rangeEnd = shiftDateKey(rangeStart, 6);
  const weekDates = Array.from({ length: 7 }, (_, index) => shiftDateKey(rangeStart, index));
  const visibleDates = viewMode === "week" ? weekDates : [selectedDate];
  const todayKey = dateKeyInTimeZone(new Date(), timezone);
  const currentMinute = getCurrentMinute(timezone);
  const visibleBlocks = blocks.filter((block) => visibleDates.includes(block.activity_date));
  const editingBlock = blocks.find((block) => block.client_id === editingId);

  useEffect(() => {
    const widthMedia = window.matchMedia("(max-width: 767px)");
    const pointerMedia = window.matchMedia("(pointer: coarse)");
    const apply = () => {
      if (!viewTouched.current) setViewMode(widthMedia.matches ? "day" : "week");
      setIsMobileInput(widthMedia.matches && pointerMedia.matches);
    };
    apply();
    widthMedia.addEventListener("change", apply);
    pointerMedia.addEventListener("change", apply);
    return () => {
      widthMedia.removeEventListener("change", apply);
      pointerMedia.removeEventListener("change", apply);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setClockTick((value) => value + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!scrollRef.current) return;
    const targetMinute = visibleDates.includes(todayKey) ? Math.max(0, currentMinute - 120) : 240;
    scrollRef.current.scrollTop = targetMinute * MINUTE_PX;
    // Scroll only on the first calendar mount / range change, not every minute.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeStart, viewMode]);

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
    const interaction = interactionRef.current;
    if (!interaction) return blocksRef.current;
    if (interaction.type === "create") return blocksRef.current.filter((block) => block.client_id !== interaction.blockId);
    return blocksRef.current.map((block) => (block.client_id === interaction.blockId ? interaction.original : block));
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
    };
  }, []);

  const onNavigate = useEffectEvent(async (href: string) => {
    if (await queueSave()) {
      router.push(href);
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

  function closeEditor() {
    const date = editingBlock?.activity_date;
    setEditingId(null);
    if (date) void goToDate(date);
  }

  function clearLongPressTimer() {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }

  function clearPendingMobileTouch() {
    clearLongPressTimer();
    pendingMobileTouchRef.current = null;
  }

  const dayBlocksOf = (date: string, exceptId?: string) =>
    blocksRef.current.filter((block) => block.activity_date === date && block.client_id !== exceptId);

  /** The current time rounded down to a slot, for today only. */
  const nowOn = (date: string) => (date === todayKey ? Math.floor(currentMinute / SNAP) * SNAP : undefined);

  function addBlockAt(date = selectedDate, minute?: number) {
    if (!selectedCategory) return;
    const others = dayBlocksOf(date);
    const now = nowOn(date);
    let at = minute;
    if (at === undefined && now !== undefined) {
      // The last quarter hour if it is still empty, else after the activity that is running.
      const last = Math.max(0, now - SNAP);
      const covering = (at: number) => others.filter((block) => block.start_minute <= at && block.end_minute > at);
      at = covering(last).length ? Math.max(now, ...covering(now).map((block) => block.end_minute)) : last;
    }
    at ??= others.length ? Math.max(...others.map((block) => block.end_minute)) : 480;
    const block: CalendarBlock = {
      client_id: makeClientId(),
      activity_date: date,
      ...gapAt(others, Math.min(1425, at), now),
      category_id: selectedCategory,
      title: categoryMap.get(selectedCategory)?.name ?? null,
      note: null,
      source: "manual",
    };
    if (!canPlace(block, blocksRef.current)) {
      setNotice({ text: TOO_MANY, error: true });
      return;
    }
    mutateBlocks((current) => [...current, block]);
    markDatesDirty(date);
    setEditingId(block.client_id);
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
      mutateBlocks((current) => [...current, ...copies]);
      markDatesDirty(target);
      const ids = new Set(copies.map((block) => block.client_id));
      setNotice({
        text: `${copies.length} aktivitas disalin`,
        undo: () => {
          mutateBlocks((current) => current.filter((block) => !ids.has(block.client_id)));
          markDatesDirty(target);
        },
      });
    } catch {
      setNotice({ text: "Hari sebelumnya gagal dimuat.", error: true });
    } finally {
      setLoading(false);
    }
  }

  function startCreate(event: ReactPointerEvent<HTMLDivElement>, date: string) {
    if (event.pointerType === "touch" || event.button !== 0 || !selectedCategory || !timelineGridRef.current) return;
    const minute = Math.min(1425, minutesFromPointer(event.clientY, timelineGridRef.current));
    const block: CalendarBlock = {
      client_id: makeClientId(),
      activity_date: date,
      start_minute: minute,
      end_minute: Math.min(1440, minute + 60),
      category_id: selectedCategory,
      title: categoryMap.get(selectedCategory)?.name ?? null,
      note: null,
      source: "manual",
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    interactionRef.current = {
      type: "create",
      pointerId: event.pointerId,
      blockId: block.client_id,
      anchorMinute: minute,
      original: block,
      moved: false,
    };
    mutateBlocks((current) => [...current, block]);
  }

  function startMove(event: ReactPointerEvent<HTMLDivElement>, block: CalendarBlock) {
    if (event.button !== 0) return;
    event.stopPropagation();

    if (event.pointerType === "touch" && isMobileInput && armedBlockId !== block.client_id) {
      clearPendingMobileTouch();
      if (armedBlockId) setArmedBlockId(null);
      const pending: PendingMobileTouch = {
        pointerId: event.pointerId,
        blockId: block.client_id,
        startClientX: event.clientX,
        startClientY: event.clientY,
        moved: false,
        longPressed: false,
      };
      pendingMobileTouchRef.current = pending;
      longPressTimerRef.current = window.setTimeout(() => {
        const current = pendingMobileTouchRef.current;
        if (!current || current.pointerId !== event.pointerId || current.moved) return;
        current.longPressed = true;
        setArmedBlockId(block.client_id);
        setNotice({ text: "Geser blok untuk memindahkan. Ketuk area kosong untuk batal." });
        if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(15);
      }, MOBILE_HOLD_MS);
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    interactionRef.current = {
      type: "move",
      pointerId: event.pointerId,
      blockId: block.client_id,
      original: { ...block },
      startClientX: event.clientX,
      startClientY: event.clientY,
      moved: false,
    };
    setSelectedDate(block.activity_date);
  }

  function startResize(
    event: ReactPointerEvent<HTMLDivElement>,
    block: CalendarBlock,
    type: "resize-start" | "resize-end",
  ) {
    if (event.button !== 0) return;
    if (event.pointerType === "touch" && isMobileInput && armedBlockId !== block.client_id) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    interactionRef.current = {
      type,
      pointerId: event.pointerId,
      blockId: block.client_id,
      original: { ...block },
      moved: false,
    };
    setSelectedDate(block.activity_date);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const pendingTouch = pendingMobileTouchRef.current;
    if (!interactionRef.current && pendingTouch && event.pointerId === pendingTouch.pointerId) {
      const distance = Math.hypot(
        event.clientX - pendingTouch.startClientX,
        event.clientY - pendingTouch.startClientY,
      );
      if (distance > MOBILE_SCROLL_THRESHOLD) {
        pendingTouch.moved = true;
        clearLongPressTimer();
      }
      return;
    }

    const interaction = interactionRef.current;
    const grid = timelineGridRef.current;
    if (!interaction || !grid || event.pointerId !== interaction.pointerId) return;
    if (event.pointerType === "touch") event.preventDefault();

    if (interaction.type === "create") {
      const pointerMinute = minutesFromPointer(event.clientY, grid);
      interaction.moved = Math.abs(pointerMinute - interaction.anchorMinute) >= SNAP;
      if (!interaction.moved) return;

      const start = pointerMinute < interaction.anchorMinute ? pointerMinute : interaction.anchorMinute;
      const end = pointerMinute < interaction.anchorMinute
        ? interaction.anchorMinute
        : Math.max(interaction.anchorMinute + MIN_DURATION, pointerMinute);

      updateBlock(interaction.blockId, (block) => ({
        ...block,
        start_minute: Math.max(0, Math.min(1425, start)),
        end_minute: Math.max(MIN_DURATION, Math.min(1440, end)),
      }));
      return;
    }

    if (interaction.type === "move") {
      const duration = interaction.original.end_minute - interaction.original.start_minute;
      const deltaMinute = snapDelta((event.clientY - interaction.startClientY) / MINUTE_PX);
      const nextStart = clampBlockStart(interaction.original.start_minute + deltaMinute, duration);
      const nextDate = dateFromPointer(event.clientX);
      interaction.moved =
        interaction.moved ||
        Math.abs(event.clientX - interaction.startClientX) > 4 ||
        Math.abs(event.clientY - interaction.startClientY) > 4;
      updateBlock(interaction.blockId, (block) => ({
        ...block,
        activity_date: nextDate,
        start_minute: nextStart,
        end_minute: nextStart + duration,
      }));
      return;
    }

    const pointerMinute = minutesFromPointer(event.clientY, grid);
    interaction.moved = true;
    updateBlock(interaction.blockId, (block) => {
      if (interaction.type === "resize-start") {
        return {
          ...block,
          start_minute: Math.max(0, Math.min(block.end_minute - MIN_DURATION, pointerMinute)),
        };
      }
      return {
        ...block,
        end_minute: Math.min(1440, Math.max(block.start_minute + MIN_DURATION, pointerMinute)),
      };
    });
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const pendingTouch = pendingMobileTouchRef.current;
    if (!interactionRef.current && pendingTouch && event.pointerId === pendingTouch.pointerId) {
      clearLongPressTimer();
      pendingMobileTouchRef.current = null;
      if (!pendingTouch.moved && !pendingTouch.longPressed) {
        const block = blocksRef.current.find((item) => item.client_id === pendingTouch.blockId);
        if (block) setEditingId(block.client_id);
      }
      return;
    }

    const interaction = interactionRef.current;
    if (!interaction || event.pointerId !== interaction.pointerId) return;
    interactionRef.current = null;
    if (event.pointerType === "touch") setArmedBlockId(null);

    let current = blocksRef.current.find((block) => block.client_id === interaction.blockId);
    if (!current) return;

    if (interaction.type === "create" && !interaction.moved && timelineGridRef.current) {
      const { top } = timelineGridRef.current.getBoundingClientRect();
      const minute = Math.max(0, Math.min(1425, Math.floor((event.clientY - top) / MINUTE_PX / SNAP) * SNAP));
      const date = current.activity_date;
      current = { ...current, ...gapAt(dayBlocksOf(date, current.client_id), minute, nowOn(date)) };
      const filled = current;
      updateBlock(filled.client_id, () => filled);
    }

    if (!canPlace(current, blocksRef.current)) {
      if (interaction.type === "create") {
        mutateBlocks((items) => items.filter((block) => block.client_id !== interaction.blockId));
      } else {
        mutateBlocks((items) =>
          items.map((block) => (block.client_id === interaction.blockId ? interaction.original : block)),
        );
      }
      setNotice({ text: TOO_MANY, error: true });
      return;
    }

    if (interaction.type === "create") {
      markDatesDirty(current.activity_date);
      setSelectedDate(current.activity_date);
      setEditingId(current.client_id);
      return;
    }

    if (interaction.type === "move") {
      if (!interaction.moved) {
        setEditingId(current.client_id);
        return;
      }
      markDatesDirty(interaction.original.activity_date, current.activity_date);
      setSelectedDate(current.activity_date);
      return;
    }

    markDatesDirty(interaction.original.activity_date, current.activity_date);
  }

  function handlePointerCancel(event: ReactPointerEvent<HTMLDivElement>) {
    const pendingTouch = pendingMobileTouchRef.current;
    if (pendingTouch && pendingTouch.pointerId === event.pointerId) {
      clearPendingMobileTouch();
      return;
    }

    const interaction = interactionRef.current;
    if (!interaction || interaction.pointerId !== event.pointerId) return;
    interactionRef.current = null;
    if (interaction.type === "create") {
      mutateBlocks((items) => items.filter((block) => block.client_id !== interaction.blockId));
    } else {
      mutateBlocks((items) =>
        items.map((block) => (block.client_id === interaction.blockId ? interaction.original : block)),
      );
    }
    setArmedBlockId(null);
  }

  function handleMobileDayTap(event: ReactMouseEvent<HTMLDivElement>, date: string) {
    if (!isMobileInput || event.target !== event.currentTarget) return;
    if (armedBlockId) {
      setArmedBlockId(null);
      setNotice(null);
      return;
    }
    if (!timelineGridRef.current) return;
    const { top } = timelineGridRef.current.getBoundingClientRect();
    const minute = Math.max(0, Math.min(1425, Math.floor((event.clientY - top) / MINUTE_PX / SNAP) * SNAP));
    addBlockAt(date, minute);
  }

  function applyEdit(next: TimeBlock) {
    const original = blocksRef.current.find((block) => block.client_id === editingId);
    if (!original) return null;
    const candidate: CalendarBlock = { ...original, ...next };
    if (!canPlace(candidate, blocksRef.current)) return TOO_MANY;
    updateBlock(candidate.client_id, () => candidate);
    markDatesDirty(original.activity_date, candidate.activity_date);
    return null;
  }

  /** An activity past midnight is stored as two blocks, one per day. */
  function continueTomorrow(next: TimeBlock, endMinute: number) {
    if (!editingBlock) return null;
    const tonight: CalendarBlock = { ...editingBlock, ...next, end_minute: 1440 };
    const tomorrow: CalendarBlock = {
      ...tonight,
      id: undefined,
      client_id: makeClientId(),
      activity_date: shiftDateKey(tonight.activity_date, 1),
      start_minute: 0,
      end_minute: endMinute,
    };
    if (!canPlace(tonight, blocksRef.current) || !canPlace(tomorrow, blocksRef.current)) return TOO_MANY;
    mutateBlocks((items) => [...items.map((block) => (block.client_id === tonight.client_id ? tonight : block)), tomorrow]);
    markDatesDirty(editingBlock.activity_date, tonight.activity_date, tomorrow.activity_date);
    closeEditor();
    return null;
  }

  function deleteEditingBlock() {
    if (!editingBlock) return;
    const removed = editingBlock;
    mutateBlocks((items) => items.filter((block) => block.client_id !== removed.client_id));
    markDatesDirty(removed.activity_date);
    setEditingId(null);
    setNotice({
      text: "Aktivitas dihapus",
      undo: () => {
        if (!canPlace(removed, blocksRef.current)) {
          setNotice({ text: TOO_MANY, error: true });
          return;
        }
        mutateBlocks((items) => [...items, removed]);
        markDatesDirty(removed.activity_date);
      },
    });
  }

  function duplicateEditingBlock() {
    if (!editingBlock) return null;
    const duration = editingBlock.end_minute - editingBlock.start_minute;
    const start = clampBlockStart(editingBlock.end_minute, duration);
    const copy: CalendarBlock = {
      ...editingBlock,
      id: undefined,
      client_id: makeClientId(),
      start_minute: start,
      end_minute: start + duration,
    };
    if (!canPlace(copy, blocksRef.current)) return "Tidak ada ruang setelah aktivitas ini.";
    mutateBlocks((items) => [...items, copy]);
    markDatesDirty(copy.activity_date);
    setEditingId(copy.client_id);
    return null;
  }

  const headerYear = selectedDate.slice(0, 4) === todayKey.slice(0, 4) ? undefined : "numeric";
  const headerLabel =
    viewMode === "week"
      ? `${shortDate(rangeStart, rangeStart.slice(0, 7) === rangeEnd.slice(0, 7) ? { month: undefined } : {})} – ${shortDate(rangeEnd, { year: headerYear })}`
      : shortDate(selectedDate, { weekday: "short", year: headerYear });
  const dayIsEmpty = !loading && !blocks.some((block) => block.activity_date === selectedDate);
  const navButton = "grid size-11 shrink-0 place-items-center rounded-lg border border-border hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 sm:size-9";
  const chip = "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 sm:min-h-8 sm:px-3";

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden" onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={handlePointerCancel}>
      <h1 className="sr-only">Timeline</h1>
      <div className="shrink-0 border-b border-border bg-card px-3 py-2 sm:p-4">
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
            <div role="group" aria-label="Tampilan" className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5 sm:p-1">
              {([["week", "Minggu", CalendarDays], ["day", "Hari", Clock3]] as const).map(([mode, label, Icon]) => (
                <button key={mode} type="button" aria-label={label} aria-pressed={viewMode === mode} onClick={() => setView(mode)} className={`inline-flex min-h-10 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-primary sm:min-h-7 ${viewMode === mode ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}><Icon className="size-4 sm:size-3.5" aria-hidden="true" /><span className="hidden sm:inline">{label}</span></button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-2 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] sm:mt-3">
          {selectedDate !== todayKey ? <button type="button" onClick={() => void goToDate(todayKey)} disabled={loading} className={`${chip} border-border font-semibold hover:bg-muted`}>Hari ini</button> : null}
          {dayIsEmpty ? <button type="button" onClick={() => void copyPreviousDay()} className={`${chip} border-primary hover:bg-muted`}><Copy className="size-3.5" aria-hidden="true" /> Salin kemarin</button> : null}
          <button type="button" onClick={() => addBlockAt()} className={`${chip} border-dashed border-muted-foreground/60 hover:bg-muted`}><Plus className="size-3.5" aria-hidden="true" /> Blok baru</button>
          {activeCategories.map((category) => (
            <button
              type="button"
              key={category.id}
              aria-pressed={selectedCategory === category.id}
              onClick={() => setSelectedCategory(category.id)}
              className={`${chip} ${selectedCategory === category.id ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted"}`}
            >
              <span className="size-2 rounded-full" style={{ backgroundColor: category.color }} />
              {category.name}
            </button>
          ))}
        </div>
      </div>

      <div aria-live="polite" className="pointer-events-none absolute inset-x-3 bottom-3 z-[70] flex justify-center">
        {notice ? (
          <div className={`pointer-events-auto flex min-h-11 items-center gap-3 rounded-lg border bg-card px-3.5 text-sm shadow-lg ${notice.error ? "border-rose-500/40 text-rose-700 dark:text-rose-300" : "border-border"}`}>
            {notice.text}
            {notice.undo ? <button type="button" onClick={() => { setNotice(null); notice.undo?.(); }} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-emerald-700 focus-visible:outline-2 focus-visible:outline-primary dark:text-emerald-300"><Undo2 className="size-4" aria-hidden="true" /> Urungkan</button> : null}
          </div>
        ) : null}
      </div>

      <section className="min-h-0 flex-1 overflow-hidden border-x border-b border-border bg-card">
        <div
          ref={scrollRef}
          className="h-full overflow-auto overscroll-contain"
          style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-x pan-y" }}
        >
          <div className={viewMode === "week" ? "min-w-[980px]" : "min-w-0"}>
            <div
              className="sticky top-0 z-40 grid border-b border-border bg-card/95 backdrop-blur"
              style={{ gridTemplateColumns: `64px repeat(${visibleDates.length}, minmax(0, 1fr))` }}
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
                    className={`border-r border-border px-2 py-2 text-center transition-colors last:border-r-0 ${active ? "bg-primary/5" : "hover:bg-muted/60"}`}
                  >
                    <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                      {shortDate(date, { weekday: "short", day: undefined, month: undefined })}
                    </div>
                    <div className={`mx-auto mt-1 grid size-9 place-items-center rounded-full text-lg font-medium ${today ? "bg-primary text-primary-foreground" : ""}`}>
                      {Number(date.slice(-2))}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid" style={{ gridTemplateColumns: "64px minmax(0, 1fr)" }}>
              <div className="relative border-r border-border bg-card" style={{ height: DAY_HEIGHT }}>
                {Array.from({ length: 24 }, (_, hour) => (
                  <div
                    key={hour}
                    className="absolute right-2 -translate-y-1/2 font-mono text-[10px] tabular-nums text-muted-foreground"
                    style={{ top: hour * HOUR_HEIGHT }}
                  >
                    {minuteLabel(hour * 60)}
                  </div>
                ))}
              </div>

              <div
                ref={timelineGridRef}
                className="relative grid bg-card"
                style={{
                  height: DAY_HEIGHT,
                  gridTemplateColumns: `repeat(${visibleDates.length}, minmax(0, 1fr))`,
                }}
              >
                {Array.from({ length: 25 }, (_, hour) => (
                  <div
                    key={hour}
                    className="pointer-events-none absolute inset-x-0 border-t border-border/80"
                    style={{ top: hour * HOUR_HEIGHT }}
                  />
                ))}
                {Array.from({ length: 96 }, (_, slot) => (
                  <div
                    key={`minor-${slot}`}
                    className={`pointer-events-none absolute inset-x-0 border-t ${slot % 4 === 0 ? "border-transparent" : "border-border/20"}`}
                    style={{ top: slot * SNAP * MINUTE_PX }}
                  />
                ))}

                {visibleDates.map((date) => {
                  const dayBlocks = visibleBlocks.filter((block) => block.activity_date === date);
                  const layout = dayLayout(dayBlocks);
                  return (
                    <div
                      key={date}
                      data-day={date}
                      onPointerDown={(event) => startCreate(event, date)}
                      onClick={(event) => handleMobileDayTap(event, date)}
                      className={`relative border-r border-border/80 last:border-r-0 ${selectedDate === date ? "bg-primary/[0.015]" : ""}`}
                      style={{ height: DAY_HEIGHT, touchAction: isMobileInput ? "pan-x pan-y" : "auto" }}
                    >
                      {date === todayKey ? (
                        <div
                          className="pointer-events-none absolute inset-x-0 z-30 flex items-center"
                          style={{ top: currentMinute * MINUTE_PX }}
                        >
                          <span className="-ml-1 size-2.5 rounded-full bg-rose-500" />
                          <span className="h-px flex-1 bg-rose-500" />
                        </div>
                      ) : null}

                      {dayBlocks.map((block) => {
                        const category = categoryMap.get(block.category_id);
                        const position = layout.get(block.client_id) ?? { lane: 0, split: false };
                        const height = Math.max(18, (block.end_minute - block.start_minute) * MINUTE_PX - 2);
                        const left = position.split ? `calc(${position.lane * 50}% + 3px)` : "3px";
                        const width = position.split ? "calc(50% - 6px)" : "calc(100% - 6px)";
                        const color = category?.color ?? "#64748b";
                        const foreground = textColor(color);
                        const armed = armedBlockId === block.client_id;
                        return (
                          <div
                            key={block.client_id}
                            onPointerDown={(event) => startMove(event, block)}
                            onClick={(event) => event.stopPropagation()}
                            onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setEditingId(block.client_id); } }}
                            role="button"
                            tabIndex={0}
                            className={`group absolute overflow-hidden focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground rounded-md border border-black/10 px-2 py-1 shadow-sm transition-[box-shadow,transform] hover:z-30 hover:shadow-md dark:border-white/10 ${armed ? "z-40 ring-2 ring-white/90 ring-offset-2 ring-offset-background" : "z-20"}`}
                            style={{
                              top: block.start_minute * MINUTE_PX + 1,
                              height,
                              left,
                              width,
                              backgroundColor: color,
                              color: foreground,
                              touchAction: isMobileInput ? (armed ? "none" : "pan-x pan-y") : "none",
                              cursor: armed ? "grabbing" : "grab",
                            }}
                            title={`${block.title || category?.name || "Aktivitas"} · ${minuteLabel(block.start_minute)}–${minuteLabel(block.end_minute)}`}
                          >
                            {armed ? (
                              <div className="pointer-events-none absolute right-1 top-1 rounded bg-black/25 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                                move
                              </div>
                            ) : null}
                            <div
                              onPointerDown={(event) => startResize(event, block, "resize-start")}
                              className={`absolute inset-x-1 top-0 h-2.5 cursor-ns-resize rounded-full transition-opacity sm:h-1.5 ${armed ? "opacity-80" : "opacity-0 group-hover:opacity-80"}`}
                              style={{ backgroundColor: foreground }}
                            />
                            <div className="truncate text-[11px] font-semibold leading-4 sm:text-xs">
                              {block.title || category?.name || "Aktivitas"}
                            </div>
                            {height >= 34 ? (
                              <div className="truncate text-[10px] leading-3 opacity-90">
                                {minuteLabel(block.start_minute)} – {minuteLabel(block.end_minute)}
                              </div>
                            ) : null}
                            {height >= 54 ? (
                              <div className="mt-0.5 truncate text-[10px] leading-3 opacity-80">{category?.name}</div>
                            ) : null}
                            {height >= 74 && block.note ? (
                              <div className="mt-1 line-clamp-2 text-[10px] leading-3 opacity-75">{block.note}</div>
                            ) : null}
                            <div
                              onPointerDown={(event) => startResize(event, block, "resize-end")}
                              className={`absolute inset-x-1 bottom-0 h-2.5 cursor-ns-resize rounded-full transition-opacity sm:h-1.5 ${armed ? "opacity-80" : "opacity-0 group-hover:opacity-80"}`}
                              style={{ backgroundColor: foreground }}
                            />
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {editingBlock ? (
        <TimelineBlockEditor
          key={editingId}
          block={editingBlock}
          categories={initialCategories}
          onChange={applyEdit}
          onContinue={continueTomorrow}
          onDuplicate={duplicateEditingBlock}
          onDelete={deleteEditingBlock}
          onClose={closeEditor}
        />
      ) : null}
    </div>
  );
}
