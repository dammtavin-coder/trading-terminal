import type { Bar } from "../../lib/types";
import { pct, isInsideDay } from "./core";

export type Day2Status = "Watch" | "Confirmed" | "Broke" | "Inside" | "Flat";
export type Day2 = {
  side: "long" | "short";
  triggerDate: string;      // ET date of the Strong Day 1
  triggerClose: number;
  triggerMove: number;      // % move on Day 1
  day: number;              // 1 = today is Day 1, 2 = Day 2 …
  stage: "Day 1" | "Day 2" | "Day 3" | "Day 3+";
  status: Day2Status;
  sinceTrigger: number | null;
};

/**
 * DAY 2/3 TRACKER
 * A "Strong Day 1" is a session that closed ≥ movePct away from the prior close on ≥ volMult × its
 * 30-day average volume. We then follow it for the next sessions:
 *   Confirmed – today is through yesterday's high (long) / low (short) in the Day-1 direction
 *   Broke     – today is through yesterday's low (long) / high (short), against the move
 *   Inside    – today's range is inside yesterday's
 *   Flat      – within ±0.5% of yesterday's close
 *   Watch     – anything else
 * Everything is re-derived from daily bars, so nothing is lost when the server restarts.
 *
 * `history` = completed sessions (oldest first, NOT including today); `today` = today's partial bar.
 */
export function trackDay2(
  history: Bar[], dates: string[], today: { price: number | null; high: number | null; low: number | null; vol: number | null; date: string } | null,
  opts: { movePct: number; volMult: number; maxDays?: number }
): Day2 | null {
  const maxDays = opts.maxDays ?? 5;
  const n = history.length;
  const avgVolBefore = (i: number) => {
    const s = history.slice(Math.max(0, i - 30), i);
    return s.length >= 10 ? s.reduce((a, b) => a + b.v, 0) / s.length : null;
  };
  const isTrigger = (bar: Bar, prevClose: number, avg: number | null) => {
    const m = pct(bar.c, prevClose);
    return m != null && avg != null && Math.abs(m) >= opts.movePct && bar.v >= opts.volMult * avg ? m : null;
  };

  // Today itself as Day 1?
  if (today?.price != null && today.vol != null && n >= 1) {
    const m = isTrigger({ t: 0, o: 0, h: 0, l: 0, c: today.price, v: today.vol }, history[n - 1].c, avgVolBefore(n));
    if (m != null) {
      return { side: m > 0 ? "long" : "short", triggerDate: today.date, triggerClose: today.price, triggerMove: m, day: 1, stage: "Day 1", status: "Watch", sinceTrigger: 0 };
    }
  }

  // Most recent trigger within the last `maxDays - 1` completed sessions
  for (let i = n - 1; i >= Math.max(1, n - (maxDays - 1)); i--) {
    const m = isTrigger(history[i], history[i - 1].c, avgVolBefore(i));
    if (m == null) continue;
    const side = m > 0 ? "long" : "short";
    const day = n - i + 1; // trigger yesterday (i = n-1) → today is Day 2
    const y = history[n - 1];
    const price = today?.price ?? null;
    let status: Day2Status = "Watch";
    const chg = pct(price, y.c);
    if (price != null) {
      if (isInsideDay(today?.high ?? null, today?.low ?? null, y.h, y.l)) status = "Inside";
      if (side === "long" ? price > y.h : price < y.l) status = "Confirmed";
      else if (side === "long" ? price < y.l : price > y.h) status = "Broke";
      else if (status !== "Inside" && chg != null && Math.abs(chg) < 0.5) status = "Flat";
    }
    return {
      side, triggerDate: dates[i], triggerClose: history[i].c, triggerMove: m, day,
      stage: day === 2 ? "Day 2" : day === 3 ? "Day 3" : "Day 3+",
      status, sinceTrigger: pct(price, history[i].c),
    };
  }
  return null;
}
