const clamp = (x: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x));

/**
 * SECTOR ROTATION SCORE (0–100)
 *
 *   relative strength   35%  : 50 + 25 × (ETF % change − SPY % change), clamped 0–100
 *                              (beating SPY by 2 points scores 100, lagging by 2 scores 0)
 *   beating the market  25%  : % of holdings whose % change > SPY's
 *   advancing           25%  : % of holdings up on the day
 *   participation       15%  : ETF RVOL, 2× or more = 100
 *
 * If a part is missing (e.g. no holdings list, or no RVOL yet), its weight is shared among the
 * parts we do have, so the score is never made up.
 */
export function rotationScore(p: {
  etfChg: number | null; spyChg: number | null; pctBeating: number | null; pctAdvancing: number | null; rvol: number | null;
}): number | null {
  const parts: [number, number][] = [];
  if (p.etfChg != null && p.spyChg != null) parts.push([clamp(50 + 25 * (p.etfChg - p.spyChg)), 0.35]);
  if (p.pctBeating != null) parts.push([clamp(p.pctBeating), 0.25]);
  if (p.pctAdvancing != null) parts.push([clamp(p.pctAdvancing), 0.25]);
  if (p.rvol != null) parts.push([clamp((p.rvol / 2) * 100), 0.15]);
  if (!parts.length) return null;
  const w = parts.reduce((a, [, wt]) => a + wt, 0);
  return Math.round(parts.reduce((a, [v, wt]) => a + v * wt, 0) / w);
}

/**
 * DAY 2/3 SETUP SCORE (0–100)
 *
 *   levels  40 : long  → where price sits in yesterday's range (at PDL = 0, at/above PDH = 40)
 *                short → mirrored (at/below PDL = 40)
 *   volume  35 : RVOL, 3× or more = 35
 *   news    25 : a story in the last 24 h = 25, in the last 3 days = 12
 */
export function setupScore(p: {
  side: "long" | "short"; price: number | null; pdh: number | null; pdl: number | null;
  rvol: number | null; newsAgeHours: number | null;
}): number | null {
  if (p.price == null || p.pdh == null || p.pdl == null) return null;
  const range = p.pdh - p.pdl;
  let pos = range > 0 ? (p.price - p.pdl) / range : p.price >= p.pdh ? 1 : 0;
  if (p.side === "short") pos = 1 - pos;
  const levels = 40 * Math.max(0, Math.min(1, pos));
  const volume = p.rvol != null ? 35 * Math.min(p.rvol / 3, 1) : 0;
  const news = p.newsAgeHours == null ? 0 : p.newsAgeHours <= 24 ? 25 : p.newsAgeHours <= 72 ? 12 : 0;
  return Math.round(levels + volume + news);
}

export type Bias = "Strong Bullish" | "Bullish" | "Neutral" | "Bearish" | "Strong Bearish";

/**
 * MARKET BIAS: 60% breadth (advancers share, centred on 50%) + 40% average of SPY and QQQ % change
 * (±1.5% = full weight).  ≥ 0.5 Strong Bullish, ≥ 0.15 Bullish, > −0.15 Neutral, > −0.5 Bearish.
 */
export function marketBias(advancers: number, decliners: number, spyChg: number | null, qqqChg: number | null): Bias | null {
  const total = advancers + decliners;
  const idx = [spyChg, qqqChg].filter((x): x is number => x != null);
  if (!total && !idx.length) return null;
  const breadth = total ? (advancers / total - 0.5) * 2 : 0;
  const index = idx.length ? Math.max(-1, Math.min(1, idx.reduce((a, b) => a + b, 0) / idx.length / 1.5)) : 0;
  const s = 0.6 * breadth + 0.4 * index;
  if (s >= 0.5) return "Strong Bullish";
  if (s >= 0.15) return "Bullish";
  if (s > -0.15) return "Neutral";
  if (s > -0.5) return "Bearish";
  return "Strong Bearish";
}

/** Sector card status from % change and rotation score. */
export function sectorStatus(chg: number | null, score: number | null): "Strong bullish" | "Mixed" | "Weak" | "Bearish" | null {
  if (chg == null) return null;
  if (chg >= 1 && (score ?? 50) >= 60) return "Strong bullish";
  if (chg > -0.5) return "Mixed";
  if (chg > -1.5) return "Weak";
  return "Bearish";
}
