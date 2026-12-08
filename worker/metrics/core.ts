import type { Bar, EmaStatus, Tag } from "../../lib/types";

/** % change from `from` to `to`; null if either is missing. */
export function pct(to: number | null | undefined, from: number | null | undefined): number | null {
  if (to == null || from == null || !isFinite(to) || !isFinite(from) || from === 0) return null;
  return ((to - from) / from) * 100;
}

/** Exponential moving average of `values` (oldest first). Returns the last value, or null if too short. */
export function ema(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const k = 2 / (period + 1);
  // seed with the simple average of the first `period` values
  let e = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < values.length; i++) e = values[i] * k + e * (1 - k);
  return e;
}

/** 8 EMA status: Above +x% / Below −x% / Testing (within ±tolerance%). */
export function emaStatus(price: number | null, e: number | null, tolerancePct: number): EmaStatus {
  const d = pct(price, e);
  if (d == null) return null;
  if (Math.abs(d) <= tolerancePct) return { label: "Testing", pct: d };
  return { label: d > 0 ? "Above" : "Below", pct: d };
}

/** today's range inside yesterday's */
export function isInsideDay(high: number | null, low: number | null, pdh: number | null, pdl: number | null): boolean {
  if (high == null || low == null || pdh == null || pdl == null) return false;
  return high <= pdh && low >= pdl;
}

/** today traded through both yesterday's high and low */
export function isOutsideDay(high: number | null, low: number | null, pdh: number | null, pdl: number | null): boolean {
  if (high == null || low == null || pdh == null || pdl == null) return false;
  return high > pdh && low < pdl;
}

/** Where the price sits inside the PDL→PDH range: 0 = at PDL, 1 = at PDH (can go outside 0–1). */
export function rangePosition(price: number | null, low: number | null, high: number | null): number | null {
  if (price == null || low == null || high == null || high <= low) return null;
  return (price - low) / (high - low);
}

export type TagInput = {
  price: number | null; pdh: number | null; pdl: number | null; pmh: number | null; pml: number | null;
  dayHigh: number | null; dayLow: number | null; gap: number | null; hasNews: boolean;
  largeGapPct: number; dayStage?: "Day 2" | "Day 3+" | null;
};

export function tagsFor(x: TagInput): Tag[] {
  const t: Tag[] = [];
  if (x.price != null) {
    if (x.pdh != null && x.price > x.pdh) t.push("Above PDH");
    if (x.pdl != null && x.price < x.pdl) t.push("Below PDL");
    if (x.pmh != null && x.price > x.pmh) t.push("Above PMH");
    if (x.pml != null && x.price < x.pml) t.push("Below PML");
  }
  if (isInsideDay(x.dayHigh, x.dayLow, x.pdh, x.pdl)) t.push("Inside Day");
  if (isOutsideDay(x.dayHigh, x.dayLow, x.pdh, x.pdl)) t.push("Outside Day");
  if (x.gap != null && Math.abs(x.gap) >= x.largeGapPct) t.push("Large Gap");
  if (x.hasNews) t.push("News");
  if (x.dayStage) t.push(x.dayStage);
  return t;
}

/** average of `n` values before index `end` (exclusive) */
export function avgVolume(bars: Bar[], n: number, end = bars.length): number | null {
  const slice = bars.slice(Math.max(0, end - n), end);
  if (slice.length < Math.min(n, 5)) return null;
  return slice.reduce((a, b) => a + b.v, 0) / slice.length;
}
