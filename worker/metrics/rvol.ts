import { SLOTS } from "./sessions";
import { PRE_START } from "./time";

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

/**
 * Average cumulative volume at an exact minute (ET), interpolating inside the half-hour slot.
 * Example: at 10:12 (slot 12 = 10:00–10:30) → cum at 10:00 + 12/30 of the 10:00–10:30 volume.
 */
export function profileAt(profile: number[] | null, minute: number): number | null {
  if (!profile) return null;
  const off = minute - PRE_START;
  if (off <= 0) return null;
  const i = Math.floor(off / 30);
  if (i >= SLOTS) return profile[SLOTS - 1];
  const before = i > 0 ? profile[i - 1] : 0;
  return before + ((off % 30) / 30) * (profile[i] - before);
}

/** RVOL at an exact minute: today's volume so far ÷ the usual volume by that minute. */
export function rvolAtMinute(todayCum: number, profile: number[] | null, minute: number): number | null {
  const base = profileAt(profile, minute);
  return base && base > 0 ? todayCum / base : null;
}

/** Same, for stocks without their own history: ADV × the market-wide share traded by that minute. */
export function rvolFromCurveAt(todayVol: number, adv: number | null, curve: number[] | null, minute: number): number | null {
  const frac = profileAt(curve, minute);
  return adv && frac && frac > 0 ? todayVol / (adv * frac) : null;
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
