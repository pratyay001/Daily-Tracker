// Date + formatting helpers. Dates are plain YYYY-MM-DD strings in local time.

export function toKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function todayKey(): string {
  return toKey(new Date());
}

export function parseKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key: string, days: number): string {
  const d = parseKey(key);
  d.setDate(d.getDate() + days);
  return toKey(d);
}

/** Monday of the week containing `key`. */
export function weekStartKey(key: string): string {
  const d = parseKey(key);
  const dow = d.getDay(); // 0 = Sunday
  const offset = dow === 0 ? -6 : 1 - dow;
  d.setDate(d.getDate() + offset);
  return toKey(d);
}

export function fmtDayLong(key: string): string {
  return parseKey(key).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function fmtDayShort(key: string): string {
  return parseKey(key).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function weekdayLetter(key: string): string {
  return parseKey(key).toLocaleDateString(undefined, { weekday: "narrow" });
}

export function dayOfMonth(key: string): number {
  return parseKey(key).getDate();
}

/** 0 -> "0m", 45 -> "45m", 60 -> "1h", 135 -> "2h 15m" */
export function fmtMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function pct(done: number, target: number): number {
  if (target <= 0) return done > 0 ? 100 : 0;
  return Math.round((done / target) * 100);
}
