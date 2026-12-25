"use client";

import { type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, useId } from "react";
import type { CategoryClassification } from "@/lib/types";

export const classMeta: Record<CategoryClassification, { label: string; color: string }> = {
  productive: { label: "Produktif", color: "var(--chart-productive)" },
  recovery: { label: "Istirahat", color: "var(--chart-recovery)" },
  leisure: { label: "Hiburan", color: "var(--chart-leisure)" },
  distraction: { label: "Distraksi", color: "var(--chart-distraction)" },
  neutral: { label: "Netral", color: "var(--chart-neutral)" },
};

export const shade = (share: number) =>
  `color-mix(in srgb, var(--chart-productive) ${Math.round(Math.min(1, share) * 100)}%, var(--muted))`;

export function dateLabel(date: string, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) {
  return new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", ...options }).format(new Date(`${date}T12:00:00Z`));
}

export function Card({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return <section aria-label={label} className={`min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5 ${className}`}>{children}</section>;
}

export function Dot({ color }: { color: string }) {
  return <span aria-hidden="true" className="size-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />;
}

export function Toggle<T extends string>({ label, options, value, onChange, full = false }: {
  label: string;
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  full?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className={`${full ? "grid w-full auto-cols-fr grid-flow-col sm:inline-grid sm:w-auto" : "inline-flex"} rounded-lg border border-border bg-muted/50 p-1`}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`min-h-11 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary sm:min-h-9 ${value === option.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Ring with a percentage. `dashed` marks a value that rests on too few records. */
export function Ring({ percent, size, color = "var(--chart-productive)", rest = "var(--muted)", dashed = false, label, children }: {
  percent: number;
  size: number;
  color?: string;
  rest?: string;
  dashed?: boolean;
  label: string;
  children: ReactNode;
}) {
  const value = Math.max(0, Math.min(100, percent));
  let dash = `${value} 100`;
  if (dashed && value) {
    const parts: number[] = [];
    for (let at = 0; at < value; at += 4) parts.push(Math.min(2.5, value - at), 1.5);
    dash = `${parts.slice(0, -1).join(" ")} 100`;
  }
  return (
    <div role="img" aria-label={label} className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg aria-hidden="true" viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
        <circle cx="50" cy="50" r="43" fill="none" stroke={rest} strokeWidth="10" />
        {value ? <circle cx="50" cy="50" r="43" fill="none" stroke={color} strokeWidth="10" pathLength="100" strokeDasharray={dash} className="transition-[stroke-dasharray] duration-200 motion-reduce:transition-none" /> : null}
      </svg>
      <div className="relative text-center">{children}</div>
    </div>
  );
}

/**
 * One tab stop for a whole chart. Children mark each cell with `cellProps(index)`;
 * hover, tap and the arrow keys all select a cell.
 */
export function Cells({ label, count, active, onActive, stepX = 1, stepY = 1, className = "", style, children }: {
  label: string;
  count: number;
  active: number | null;
  onActive: (index: number | null) => void;
  stepX?: number;
  stepY?: number;
  className?: string;
  style?: CSSProperties;
  children: (cellProps: (index: number, label: string) => Record<string, unknown>) => ReactNode;
}) {
  const id = useId();

  function pick(event: PointerEvent | MouseEvent) {
    const cell = (event.target as Element).closest<HTMLElement>("[data-cell]");
    if (cell) onActive(Number(cell.dataset.cell));
  }

  function move(event: KeyboardEvent) {
    const steps: Record<string, number> = { ArrowLeft: -stepX, ArrowRight: stepX, ArrowUp: -stepY, ArrowDown: stepY };
    let next: number;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    else if (event.key in steps) next = active === null ? 0 : active + steps[event.key];
    else return;
    event.preventDefault();
    if (next >= 0 && next < count) onActive(next);
  }

  return (
    <div
      role="listbox"
      tabIndex={count ? 0 : -1}
      aria-label={label}
      aria-activedescendant={active === null ? undefined : `${id}-${active}`}
      onFocus={(event) => { if (active === null && event.currentTarget.matches(":focus-visible")) onActive(count - 1); }}
      onKeyDown={move}
      onPointerOver={pick}
      onClick={pick}
      onPointerLeave={(event) => { if (event.pointerType === "mouse") onActive(null); }}
      className={`rounded-md outline-offset-4 focus-visible:outline-2 focus-visible:outline-primary ${className}`}
      style={style}
    >
      {children((index, cellLabel) => ({
        id: `${id}-${index}`,
        role: "option",
        "aria-label": cellLabel,
        "aria-selected": active === index,
        "data-cell": index,
      }))}
    </div>
  );
}
