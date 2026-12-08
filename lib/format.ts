// Number formatting. Missing values always show "—".
export const DASH = "—";

export const price = (v: number | null | undefined) =>
  v == null || !isFinite(v) ? DASH : `$${v >= 1000 ? v.toFixed(2) : v >= 1 ? v.toFixed(2) : v.toFixed(v >= 0.1 ? 3 : 4)}`;
export const num2 = (v: number | null | undefined) => (v == null || !isFinite(v) ? DASH : v.toFixed(2));
export const pct = (v: number | null | undefined, digits = 2) =>
  v == null || !isFinite(v) ? DASH : `${v >= 0 ? "+" : ""}${v.toFixed(digits)}%`;
export const mult = (v: number | null | undefined) => (v == null || !isFinite(v) ? DASH : `${v.toFixed(1)}×`);

export function big(v: number | null | undefined, digits = 1): string {
  if (v == null || !isFinite(v)) return DASH;
  const a = Math.abs(v);
  const s = v < 0 ? "-" : "";
  if (a >= 1e12) return `${s}${(a / 1e12).toFixed(digits)}T`;
  if (a >= 1e9) return `${s}${(a / 1e9).toFixed(digits)}B`;
  if (a >= 1e6) return `${s}${(a / 1e6).toFixed(digits)}M`;
  if (a >= 1e3) return `${s}${(a / 1e3).toFixed(a >= 1e5 ? 0 : digits)}K`;
  return `${s}${Math.round(a)}`;
}
export const money = (v: number | null | undefined) => (v == null || !isFinite(v) ? DASH : `$${big(v, 2)}`);

export function ago(ts: number | null | undefined, now = Date.now()): string {
  if (!ts) return DASH;
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m ago`.replace(" 0m", "");
  return `${Math.floor(h / 24)}d ago`;
}

export function etTime(ts: number, seconds = true): string {
  return new Date(ts).toLocaleTimeString("en-US", {
    timeZone: "America/New_York", hour12: false, hour: "2-digit", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}),
  });
}
export function etDateShort(ts: number): string {
  return new Date(ts).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
}

export const tone = (v: number | null | undefined) => (v == null ? "text-faint" : v > 0 ? "text-up" : v < 0 ? "text-down" : "text-muted");
