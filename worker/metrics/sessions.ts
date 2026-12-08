import type { Bar } from "../../lib/types";
import { et, PRE_START, OPEN, CLOSE, AH_END } from "./time";

export type SessionRanges = {
  pmh: number | null; pml: number | null; pmVol: number;
  orHigh: number | null;                 // high of the first 30 minutes (09:30–10:00)
  orDone: boolean;                       // true once the whole 09:30–10:00 window is in
  regHigh: number | null; regLow: number | null; regOpen: number | null; regClose: number | null;
  ahHigh: number | null; ahLow: number | null; ahVol: number; ahLast: number | null;
  spark: number[];                       // closes of every bar of the day (pre → after)
  cumVolBySlot: number[];                // cumulative volume at the end of each 30-min slot from 04:00
  lastSlot: number;                      // index of the last bar present (-1 = none)
  endMin: number;                        // minute (ET) the data runs up to = end of the last bar (-1 = none)
  totalVol: number;                      // all volume 04:00 → endMin
};

/** slot index of a bar that starts `min` minutes after ET midnight, 30-min slots from 04:00 */
export const slotOf = (min: number) => Math.floor((min - PRE_START) / 30);
export const SLOTS = (AH_END - PRE_START) / 30; // 32

/**
 * Splits one day's intraday bars (any size: `barMin` minutes each) into pre-market / regular / after-hours.
 * `bars` may contain other days; only those on `date` (ET) are used.
 */
export function sessionRanges(bars: Bar[], date: string, barMin = 30): SessionRanges {
  const r: SessionRanges = {
    pmh: null, pml: null, pmVol: 0, orHigh: null, orDone: false, endMin: -1, totalVol: 0, regHigh: null, regLow: null, regOpen: null, regClose: null,
    ahHigh: null, ahLow: null, ahVol: 0, ahLast: null, spark: [], cumVolBySlot: new Array(SLOTS).fill(0), lastSlot: -1,
  };
  const slotVol = new Array(SLOTS).fill(0);
  for (const b of bars) {
    const { date: d, min } = et(b.t);
    if (d !== date || min < PRE_START || min >= AH_END) continue;
    r.spark.push(b.c);
    const s = slotOf(min);
    slotVol[s] += b.v;
    r.totalVol += b.v;
    r.endMin = Math.max(r.endMin, min + barMin);
    r.lastSlot = Math.max(r.lastSlot, s);
    if (min < OPEN) {
      r.pmh = r.pmh == null ? b.h : Math.max(r.pmh, b.h);
      r.pml = r.pml == null ? b.l : Math.min(r.pml, b.l);
      r.pmVol += b.v;
    } else if (min < CLOSE) {
      if (r.regOpen == null) r.regOpen = b.o;
      r.regClose = b.c;
      r.regHigh = r.regHigh == null ? b.h : Math.max(r.regHigh, b.h);
      r.regLow = r.regLow == null ? b.l : Math.min(r.regLow, b.l);
      if (min < OPEN + 30) r.orHigh = r.orHigh == null ? b.h : Math.max(r.orHigh, b.h);
      if (min + barMin >= OPEN + 30) r.orDone = true;
    } else {
      r.ahHigh = r.ahHigh == null ? b.h : Math.max(r.ahHigh, b.h);
      r.ahLow = r.ahLow == null ? b.l : Math.min(r.ahLow, b.l);
      r.ahVol += b.v;
      r.ahLast = b.c;
    }
  }
  let run = 0;
  for (let i = 0; i < SLOTS; i++) { run += slotVol[i]; r.cumVolBySlot[i] = run; }
  return r;
}
