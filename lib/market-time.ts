// Market clock helpers. Everything is computed in US Eastern time,
// no matter what time zone your PC is set to.

export type MarketState = "pre" | "open" | "after" | "closed";

export const MARKET_STATE_LABEL: Record<MarketState, string> = {
  pre: "Pre-Market",
  open: "Market Open",
  after: "After-Hours",
  closed: "Market Closed",
};

/** Returns the parts of `d` as seen on a clock in New York. */
export function etParts(d: Date) {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour12: false,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const p: Record<string, string> = {};
  for (const x of f.formatToParts(d)) p[x.type] = x.value;
  const hour = Number(p.hour) % 24; // some engines print "24" for midnight
  return { weekday: p.weekday, hour, minute: Number(p.minute), second: Number(p.second) };
}

/** "21:00:38" */
export function etClock(d: Date): string {
  const { hour, minute, second } = etParts(d);
  return [hour, minute, second].map((n) => String(n).padStart(2, "0")).join(":");
}

/**
 * Session from the clock alone: 4:00–9:30 pre, 9:30–16:00 open, 16:00–20:00 after.
 * Exchange holidays and half-days are NOT known here — once the worker is running
 * (step 2) the data provider's market calendar overrides this.
 */
export function marketStateAt(d: Date): MarketState {
  const { weekday, hour, minute } = etParts(d);
  if (weekday === "Sat" || weekday === "Sun") return "closed";
  const m = hour * 60 + minute;
  if (m >= 240 && m < 570) return "pre";
  if (m >= 570 && m < 960) return "open";
  if (m >= 960 && m < 1200) return "after";
  return "closed";
}
