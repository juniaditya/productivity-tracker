"use client";

import { Award, CalendarCheck, CalendarRange, Check, CheckCheck, Clock, Flame, Footprints, Hourglass, ListChecks, Lock, Minus, Shield, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Card, Ring, dateLabel } from "@/components/insight/chart-parts";
import { formatHours } from "@/lib/format";
import { type InsightBlock, type WeekStatus, streakFor } from "@/lib/insight";
import { milestoneCatalog } from "@/lib/milestones";
import type { CategoryClassification, DailyTarget } from "@/lib/types";

const weekLook: Record<WeekStatus, { icon: LucideIcon; label: string; className: string }> = {
  met: { icon: Check, label: "Tercapai", className: "border-transparent bg-primary text-primary-foreground" },
  protected: { icon: Shield, label: "Dilindungi", className: "border-primary text-foreground" },
  missed: { icon: X, label: "Terlewat", className: "border-border text-muted-foreground" },
  empty: { icon: Minus, label: "Belum dicatat", className: "border-dashed border-muted-foreground/50 text-muted-foreground" },
  running: { icon: Hourglass, label: "Berjalan", className: "border-foreground text-foreground" },
};

const badgeIcons: Record<string, LucideIcon> = {
  first_log: Footprints,
  "24_activity_hours": Clock,
  "100_activity_hours": Hourglass,
  "7_days_recorded": CalendarCheck,
  "30_days_recorded": CalendarRange,
  "10_habit_checks": ListChecks,
  "50_habit_checks": CheckCheck,
};

export function RewardCard({ blocks, classes, today, targets, unlocked }: { blocks: InsightBlock[]; classes: CategoryClassification[]; today: string; targets: DailyTarget[]; unlocked: string[] }) {
  const { streak, minutes, target, weeks } = useMemo(() => streakFor(blocks, classes, today, targets), [blocks, classes, today, targets]);
  const [note, setNote] = useState("");
  const percent = Math.round((minutes / target) * 100);

  return (
    <Card label="Reward mingguan">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3"><Flame className={`size-9 ${streak ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"}`} aria-hidden="true" /><div><p className="text-2xl font-semibold tabular-nums">{streak} minggu</p><p className="text-xs text-muted-foreground">target tercapai</p></div></div>
        <div className="flex items-center gap-3">
          <div className="text-right"><p className="font-semibold tabular-nums">{formatHours(minutes)}</p><p className="text-xs text-muted-foreground">dari {formatHours(target)}</p></div>
          <Ring size={64} percent={percent} label={`Minggu ini ${percent} persen dari target`}><span className="text-xs font-semibold tabular-nums">{percent}%</span></Ring>
        </div>
      </div>

      <div role="group" aria-label="Delapan minggu terakhir" className="mt-6 grid grid-cols-4 gap-1 sm:grid-cols-8">
        {weeks.map((week) => {
          const look = weekLook[week.status];
          const text = `${dateLabel(week.start)}: ${look.label}, ${formatHours(week.minutes)}`;
          return (
            <button key={week.start} type="button" aria-label={text} title={text} onClick={() => setNote(text)} className="grid min-h-11 place-items-center rounded-lg focus-visible:outline-2 focus-visible:outline-primary">
              <span className={`grid size-8 place-items-center rounded-full border sm:size-9 ${look.className}`}><look.icon className="size-4" aria-hidden="true" /></span>
            </button>
          );
        })}
      </div>

      <div role="group" aria-label="Lencana" className="mt-5 flex flex-wrap gap-2">
        {Object.entries(milestoneCatalog).map(([key, milestone]) => {
          const open = unlocked.includes(key);
          const Icon = badgeIcons[key] ?? Award;
          const text = `${open ? "Terbuka" : "Terkunci"}: ${milestone.description}`;
          return (
            <button key={key} type="button" aria-label={`${milestone.title}. ${text}`} title={milestone.title} onClick={() => setNote(text)} className={`relative grid size-11 place-items-center rounded-xl focus-visible:outline-2 focus-visible:outline-primary ${open ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-muted text-muted-foreground"}`}>
              <Icon className="size-5" aria-hidden="true" />
              {open ? null : <Lock className="absolute -bottom-1 -right-1 size-4 rounded-full bg-card p-0.5" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className="mt-3 min-h-8 text-xs text-muted-foreground">{note}</p>
    </Card>
  );
}
