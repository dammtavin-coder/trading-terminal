import { SLOTS } from "./sessions";

/**
 * Time-of-day adjusted RVOL.
 *
 *   RVOL = (volume so far today, up to slot k) ÷ (average volume up to slot k over the last 30 days)
 *
 * Slots are 30-minute buckets starting at 04:00 ET, so at 11:00 we compare today's 04:00–11:00
 * volume with the average 04:00–11:00 volume — not with a whole day. That's what makes a 2.1× at
 * 10 AM meaningful.
 */
export function averageProfile(days: number[][]): number[] | null {
  if (!days.length) return null;
  const out = new Array(SLOTS).fill(0);
  for (const d of days) for (let i = 0; i < SLOTS; i++) out[i] += d[i] ?? 0;
  return out.map((v) => v / days.length);
}

export function rvolAt(todayCum: number, avgProfile: number[] | null, slot: number): number | null {
  if (!avgProfile || slot < 0 || slot >= SLOTS) return null;
  const base = avgProfile[slot];
  if (!base || base <= 0) return null;
  return todayCum / base;
}

/**
 * Fallback when a stock has no intraday history: scale its 30-day average daily volume by the
 * share of a normal day's volume that has usually traded by this slot (a market-wide curve).
 */
export function rvolFromCurve(todayVol: number, adv: number | null, curve: number[] | null, slot: number): number | null {
  if (!adv || !curve || slot < 0) return null;
  const frac = curve[Math.min(slot, SLOTS - 1)];
  if (!frac || frac <= 0) return null;
  return todayVol / (adv * frac);
}

/** Normalises cumulative profiles so the regular-session close (slot 23, 15:30–16:00) = 1, then averages. */
export function marketCurve(profiles: number[][]): number[] | null {
  const norm = profiles
    .map((p) => (p[23] > 0 ? p.map((v) => v / p[23]) : null))
    .filter((p): p is number[] => p != null);
  return averageProfile(norm);
}
