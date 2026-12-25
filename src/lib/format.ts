const hours = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });

export function formatHours(minutes: number) {
  return `${hours.format(minutes / 60)} j`;
}

export function formatDuration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h}j` : "", m || !h ? `${m}m` : ""].filter(Boolean).join(" ");
}

export function minuteLabel(minute: number) {
  const h = Math.floor(minute / 60).toString().padStart(2, "0");
  const m = (minute % 60).toString().padStart(2, "0");
  return `${h}:${m}`;
}

/** Dark or white text, whichever reads better on a user-picked colour. */
export function textColor(hex: string) {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "#ffffff";
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.64 ? "#111827" : "#ffffff";
}
