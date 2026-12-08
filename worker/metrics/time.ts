// Eastern-time helpers. Market data timestamps are UTC; trading sessions are defined in New York time.
const fmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", hour12: false,
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});

const cache = new Map<number, { date: string; min: number }>();

/** ET calendar date ("2026-12-07") and minutes since ET midnight for a UTC ms timestamp. */
export function et(ts: number): { date: string; min: number } {
  const key = Math.floor(ts / 60000);
  const hit = cache.get(key);
  if (hit) return hit;
  const p: Record<string, string> = {};
  for (const x of fmt.formatToParts(new Date(ts))) p[x.type] = x.value;
  const r = { date: `${p.year}-${p.month}-${p.day}`, min: (Number(p.hour) % 24) * 60 + Number(p.minute) };
  if (cache.size > 50_000) cache.clear();
  cache.set(key, r);
  return r;
}

export const PRE_START = 4 * 60;       // 04:00
export const OPEN = 9 * 60 + 30;       // 09:30
export const CLOSE = 16 * 60;          // 16:00
export const AH_END = 20 * 60;         // 20:00

/** "Dec 4" from "2026-12-04" */
export function shortDate(d: string): string {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** UTC ms for an ET wall-clock time on an ET date ("2026-12-07", 570 = 09:30). Handles daylight saving. */
export function etToUtc(date: string, min: number): number {
  const [y, m, d] = date.split("-").map(Number);
  for (const off of [5, 4]) {
    const t = Date.UTC(y, m - 1, d, 0, min) + off * 3600_000;
    const e = et(t);
    if (e.date === date && e.min === min) return t;
  }
  return Date.UTC(y, m - 1, d, 0, min) + 5 * 3600_000;
}

/** "2026-12-07" for a JS date in ET */
export const etDate = (ts: number) => et(ts).date;

/** add calendar days to "YYYY-MM-DD" */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
