// JSON endpoints the pages call. Everything is computed from the engine's in-memory rows.
import type { IncomingMessage, ServerResponse } from "node:http";
import { gzipSync } from "node:zlib";
import type { Engine } from "./engine";
import type { NewsItem, Row, User } from "../lib/types";
import { SETTINGS, DEFAULT_FILTERS } from "../config/settings";
import { SECTOR_ETFS, SECTOR_SYMBOLS } from "../config/sectors";
import { breadth, BUCKETS } from "./metrics/breadth";
import { rotationScore, setupScore, marketBias, sectorStatus } from "./metrics/scores";
import { reactionLabel, sentiment } from "./metrics/news";
import { et, etToUtc, shortDate } from "./metrics/time";
import { pct } from "./metrics/core";

type Q = URLSearchParams;
type Filters = { minPrice: number; minVol: number; minMcap: number; minRvol: number };

const num = (q: Q, k: string, d: number) => {
  const v = q.get(k);
  return v == null || v === "" || isNaN(Number(v)) ? d : Number(v);
};
const filtersFrom = (q: Q, d: Filters): Filters => ({
  minPrice: num(q, "minPrice", d.minPrice), minVol: num(q, "minVol", d.minVol),
  minMcap: num(q, "minMcap", d.minMcap), minRvol: num(q, "minRvol", d.minRvol),
});
// A market-cap filter only lets through stocks whose market cap we actually know to be big enough
// (an unknown market cap is usually a tiny or foreign company, so it doesn't pass).
const passes = (r: Row, f: Filters, volField: "vol" | "adv" = "vol") =>
  (r.price == null || r.price >= f.minPrice) &&
  (f.minVol <= 0 || (r[volField] ?? 0) >= f.minVol) &&
  (f.minMcap <= 0 || (r.mcap != null && r.mcap >= f.minMcap)) &&
  (f.minRvol <= 0 || (r.rvol ?? 0) >= f.minRvol);

function sortRows(rows: Row[], key: string, dir: string) {
  const sign = dir === "asc" ? 1 : -1;
  const get = (r: Row): number | string | null => {
    switch (key) {
      case "ticker": return r.s;
      case "absChg": return r.chg == null ? null : Math.abs(r.chg);
      case "absAh": return r.ahPct == null ? null : Math.abs(r.ahPct);
      case "pdPos": return r.price != null && r.pdh != null && r.pdl != null && r.pdh > r.pdl ? (r.price - r.pdl) / (r.pdh - r.pdl) : null;
      default: return (r as any)[key] ?? null;
    }
  };
  return rows.sort((a, b) => {
    const x = get(a), y = get(b);
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return (x < y ? -1 : x > y ? 1 : 0) * sign;
  });
}

/** The filter tabs shared by Live Scanner and Extended Hours. */
function tabTest(e: Engine, u: User, tab: string, r: Row): boolean {
  switch (tab) {
    case "picks": return e.picksOf(u.id).some((p) => p.symbol === r.s);
    case "mine": return e.watchOf(u.id).includes(r.s);
    // "Setup Model": the trend lines up on both timeframes —
    // above yesterday's high AND the pre-market high, or below yesterday's low AND the pre-market low
    case "model": return (r.tags.includes("Above PDH") && r.tags.includes("Above PMH")) || (r.tags.includes("Below PDL") && r.tags.includes("Below PML"));
    case "news": return r.newsCount > 0;
    case "gaps": return r.tags.includes("Large Gap");
    case "outside": return r.tags.includes("Outside Day");
    case "inside": return r.tags.includes("Inside Day");
    case "day2": return !!r.day2 && r.day2.stage !== "Day 1";
    default: return true;
  }
}
const TABS = ["all", "picks", "mine", "model", "news", "gaps", "outside", "inside", "day2"];

function newsSince(e: Engine) {
  return e.prev ? etToUtc(e.prev, 16 * 60) : Date.now() - 86400_000;
}

function reaction(e: Engine, n: NewsItem) {
  const s = n.symbols[0];
  const r = e.rows.get(s);
  let base = n.basePrice;
  if (base == null) {
    // derive the price at publish time from that day's 30-min bars when we didn't see it live
    const intra = e.intraday.get(s);
    if (intra) {
      let idx = -1;
      intra.sparkT.forEach((t, i) => { if (t <= n.ts) idx = i; });
      if (idx >= 0) base = intra.today.spark[idx];
    }
  }
  const move = pct(r?.price ?? null, base);
  const label = reactionLabel(move, SETTINGS.lowImpactPct, SETTINGS.highImpactPct);
  let spark: number[] = [];
  const intra = e.intraday.get(s);
  if (intra) spark = intra.today.spark.filter((_, i) => intra.sparkT[i] >= n.ts - 30 * 60_000);
  return { move, label, spark };
}

// ---------------------------------------------------------------------- handlers
export function handlers(e: Engine, u: User) {
  const row = (s: string) => e.rows.get(s) ?? null;
  const watch = e.watchOf(u.id), myPicks = e.picksOf(u.id), myAlerts = e.alertsOf(u.id);

  return {
    "GET /api/health": () => ({ ok: true, uptime: e.uptime() }),

    "GET /api/status": () => ({
      provider: e.providerInfo(), state: e.state, current: e.current, prev: e.prev, universe: e.universe.length,
      liquid: e.liquid.size, rows: e.rows.size, news: e.news.length, filings: e.filings.length,
      persistentStorage: e.store.persistent, finnhub: !!e.finnhub, status: e.status, uptime: e.uptime(),
    }),

    "GET /api/search": (q: Q) => {
      const term = (q.get("q") || "").trim().toUpperCase();
      if (!term) return [];
      const out: { s: string; name: string; price: number | null; chg: number | null }[] = [];
      const push = (s: string) => {
        const a = e.assets.get(s);
        if (a && !out.some((o) => o.s === s)) out.push({ s, name: a.name, price: row(s)?.price ?? null, chg: row(s)?.chg ?? null });
      };
      if (e.assets.has(term)) push(term);
      for (const s of e.universe) if (s.startsWith(term)) push(s);
      for (const [s, a] of e.assets) if (out.length < 12 && a.name.toUpperCase().includes(term)) push(s);
      return out.slice(0, 12);
    },

    // ---------------------------------------------------------------- Live Scanner
    "GET /api/scanner": (q: Q) => {
      const f = filtersFrom(q, DEFAULT_FILTERS.scanner);
      const all = [...e.rows.values()].filter((r) => !INDEX_LIKE.has(r.s));
      const base = all.filter((r) => passes(r, f));
      const counts = Object.fromEntries(TABS.map((t) => [t, base.filter((r) => tabTest(e, u, t, r)).length]));
      const tab = q.get("tab") || "all";
      const term = (q.get("q") || "").toUpperCase();
      let list = base.filter((r) => tabTest(e, u, tab, r) && (!term || r.s.startsWith(term)));
      list = sortRows(list, q.get("sort") || "rvol", q.get("dir") || "desc");
      const topRvol = sortRows(base.filter((r) => r.rvol != null), "rvol", "desc")[0] ?? null;
      const topMover = sortRows(base.filter((r) => r.chg != null), "absChg", "desc")[0] ?? null;
      return {
        rows: list.slice(0, num(q, "limit", 200)), total: list.length, scanned: all.length, counts, filters: f,
        stats: {
          // signals among the stocks that pass your filters: any break of yesterday's or pre-market's high/low
          bullish: base.filter((r) => r.tags.includes("Above PDH") || r.tags.includes("Above PMH")).length,
          bullishAll: base.filter((r) => r.tags.includes("Above PDH")).length,
          bearish: base.filter((r) => r.tags.includes("Below PDL") || r.tags.includes("Below PML")).length,
          bearishAll: base.filter((r) => r.tags.includes("Below PDL")).length,
          topRvol: topRvol && { s: topRvol.s, name: topRvol.name, rvol: topRvol.rvol },
          topMover: topMover && { s: topMover.s, chg: topMover.chg, tags: topMover.tags },
        },
      };
    },

    // ---------------------------------------------------------------- Extended Hours
    "GET /api/extended": (q: Q) => {
      const session = q.get("session") || (e.state === "pre" ? "pre" : "after");
      const f = filtersFrom(q, DEFAULT_FILTERS.extended);
      const minExt = num(q, "minExtVol", 10_000);
      const all = [...e.rows.values()].filter((r) => !INDEX_LIKE.has(r.s));
      const extPct = (r: Row) => (session === "pre" ? r.pmPct : session === "after" ? r.ahPct : r.ahPct ?? r.pmPct);
      const extVol = (r: Row) => (session === "pre" ? r.pmVol : session === "after" ? r.ahVol : (r.ahVol ?? 0) + (r.pmVol ?? 0));
      const base = all.filter((r) => passes(r, f, "adv") && (extVol(r) ?? 0) >= minExt && extPct(r) != null);
      const counts = Object.fromEntries(TABS.map((t) => [t, base.filter((r) => tabTest(e, u, t, r)).length]));
      const tab = q.get("tab") || "all";
      const term = (q.get("q") || "").toUpperCase();
      let list = base.filter((r) => tabTest(e, u, tab, r) && (!term || r.s.startsWith(term)));
      const sortKey = q.get("sort") || "ext";
      list = sortKey === "ext"
        ? list.sort((a, b) => (q.get("dir") === "asc" ? 1 : -1) * ((extPct(a) ?? 0) - (extPct(b) ?? 0)))
        : sortRows(list, sortKey, q.get("dir") || "desc");
      const byExt = [...base].sort((a, b) => (extPct(b) ?? 0) - (extPct(a) ?? 0));
      const up = base.filter((r) => (extPct(r) ?? 0) >= 2), down = base.filter((r) => (extPct(r) ?? 0) <= -2);
      const pick = (r?: Row) => r && { s: r.s, pct: extPct(r), vol: extVol(r) };
      return {
        session, state: e.state,
        rows: list.slice(0, num(q, "limit", 200)).map((r) => ({ ...r, extPct: extPct(r), extVol: extVol(r) })),
        total: list.length, scanned: all.length, counts, filters: { ...f, minExtVol: minExt },
        stats: {
          gainer: pick(byExt[0]), loser: pick(byExt[byExt.length - 1]),
          outside: base.filter((r) => r.tags.includes("Outside Day")).length,
          inside: base.filter((r) => r.tags.includes("Inside Day")).length,
          gapUp: up.length, gapUpNews: up.filter((r) => r.newsCount).length,
          gapDown: down.length, gapDownNews: down.filter((r) => r.newsCount).length,
          day2: base.filter((r) => r.day2 && r.day2.stage !== "Day 1").length,
        },
      };
    },

    // ---------------------------------------------------------------- Day 2/3
    "GET /api/day2": (q: Q) => {
      const f = filtersFrom(q, DEFAULT_FILTERS.day2);
      const tracked = [...e.rows.values()].filter((r) => r.day2);
      const base = tracked.filter((r) => passes(r, f));
      const now = Date.now();
      const decorate = (r: Row) => {
        const n = e.newsBySymbol.get(r.s)?.[0];
        const newsAgeHours = n ? (now - n.ts) / 3600_000 : null;
        const score = setupScore({ side: r.day2!.side, price: r.price, pdh: r.pdh, pdl: r.pdl, rvol: r.rvol, newsAgeHours });
        const pos = r.price != null && r.pdh != null && r.pdl != null && r.pdh > r.pdl ? (r.price - r.pdl) / (r.pdh - r.pdl) : null;
        return {
          ...r, score, rangePos: pos,
          bias: pos == null ? null : pos > 0.6 ? "Bullish" : pos < 0.4 ? "Bearish" : "Neutral",
          movedLabel: shortDate(r.day2!.triggerDate),
          lastNews: n && newsAgeHours! <= 96 ? { headline: n.headline, category: n.category } : null,
          spark5: (e.daily.get(r.s)?.bars ?? []).slice(-4).map((b) => ({ c: b.c, v: b.v })).concat(r.price != null ? [{ c: r.price, v: r.vol ?? 0 }] : []),
        };
      };
      const tab = q.get("tab") || "all";
      const test = (r: Row) => {
        const d = r.day2!;
        switch (tab) {
          case "outside": return r.tags.includes("Outside Day");
          case "inside": return d.status === "Inside" || r.tags.includes("Inside Day");
          case "long": return d.side === "long";
          case "short": return d.side === "short";
          case "day2": return d.stage === "Day 2";
          case "day3": return d.day >= 3;
          default: return true;
        }
      };
      const list = base.filter(test).map(decorate).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
      const counts = Object.fromEntries(["all", "outside", "inside", "long", "short", "day2", "day3"].map((t) => {
        const save = tab; void save; // counts are per tab on the filtered base
        return [t, base.filter((r) => {
          const d = r.day2!;
          return t === "all" ? true : t === "outside" ? r.tags.includes("Outside Day") : t === "inside" ? d.status === "Inside" || r.tags.includes("Inside Day")
            : t === "long" ? d.side === "long" : t === "short" ? d.side === "short" : t === "day2" ? d.stage === "Day 2" : d.day >= 3;
        }).length];
      }));
      return {
        long: list.filter((r) => r.day2!.side === "long"), short: list.filter((r) => r.day2!.side === "short"),
        showing: list.length, tracked: tracked.length, counts, filters: f,
        stats: {
          strongDay1: base.filter((r) => r.day2!.stage === "Day 1").length,
          inside: base.filter((r) => r.day2!.status === "Inside").length,
          outside: base.filter((r) => r.tags.includes("Outside Day")).length,
          day2: base.filter((r) => r.day2!.stage === "Day 2").length,
          day3: base.filter((r) => r.day2!.day >= 3).length,
        },
      };
    },

    // ---------------------------------------------------------------- Sector Heat Map
    "GET /api/heatmap": (q: Q) => {
      const spy = row("SPY")?.chg ?? null;
      const cards = SECTOR_ETFS.map((etf) => {
        const r = row(etf.symbol);
        const members = (e.holdings.get(etf.symbol) || []).map(row).filter((x): x is Row => !!x && x.chg != null);
        const beating = spy != null && members.length ? members.filter((m) => (m.chg as number) > spy).length : null;
        const adv = members.length ? members.filter((m) => (m.chg as number) > 0).length : null;
        const score = rotationScore({
          etfChg: r?.chg ?? null, spyChg: spy,
          pctBeating: beating != null ? (beating / members.length) * 100 : null,
          pctAdvancing: adv != null ? (adv / members.length) * 100 : null, rvol: r?.rvol ?? null,
        });
        const sorted = [...members].sort((a, b) => (b.chg as number) - (a.chg as number));
        return {
          symbol: etf.symbol, name: etf.name, isSector: !!etf.isSector, chg: r?.chg ?? null, rvol: r?.rvol ?? null, score,
          members: members.length, beating, advancing: adv,
          leaders: sorted.slice(0, 3).map((m) => m.s), laggards: sorted.slice(-3).reverse().map((m) => m.s),
          status: sectorStatus(r?.chg ?? null, score),
        };
      }).sort((a, b) => (b.chg ?? -999) - (a.chg ?? -999));

      const etf = q.get("etf") || "all";
      const universe = new Set<string>();
      const chosen = etf === "all" ? SECTOR_ETFS.map((x) => x.symbol) : etf === "global" ? ["FXI", "KWEB"] : [etf];
      for (const x of chosen) for (const s of e.holdings.get(x) || []) universe.add(s);
      const holdRows = [...universe].map(row).filter((x): x is Row => !!x && x.price != null);
      const list = sortRows(holdRows, q.get("sort") || "rvol", q.get("dir") || "desc");
      const avg = (rs: Row[]) => { const v = rs.map((r) => r.chg).filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
      const all = new Set<string>();
      for (const x of SECTOR_ETFS) for (const s of e.holdings.get(x.symbol) || []) all.add(s);
      const allRows = [...all].map(row).filter((x): x is Row => !!x && x.chg != null);
      return {
        cards, rows: list.slice(0, num(q, "limit", 300)), total: list.length,
        chips: [
          { id: "all", label: "All", chg: avg(allRows) },
          ...SECTOR_SYMBOLS.map((s) => ({ id: s, label: s, chg: row(s)?.chg ?? null })),
          { id: "global", label: "Global", chg: avg(["FXI", "KWEB"].map(row).filter((x): x is Row => !!x)) },
        ],
        advancing: allRows.filter((r) => (r.chg as number) > 0).length,
        advancingPdh: allRows.filter((r) => r.tags.includes("Above PDH")).length,
        declining: allRows.filter((r) => (r.chg as number) < 0).length,
        decliningPdl: allRows.filter((r) => r.tags.includes("Below PDL")).length,
      };
    },

    // ---------------------------------------------------------------- Dashboard
    "GET /api/dashboard": () => {
      const rows = [...e.rows.values()].filter((r) => !r.isEtf && r.chg != null && r.price != null && r.price >= 1);
      const b = breadth(rows.map((r) => r.chg as number));
      const spy = row("SPY")?.chg ?? null, qqq = row("QQQ")?.chg ?? null;
      const bias = marketBias(b.advancers, b.decliners, spy, qqq);
      const heat = (handlers(e, u)["GET /api/heatmap"] as (q: Q) => any)(new URLSearchParams());
      const sectors = heat.cards.filter((c: any) => c.isSector);
      const focus = [...sectors].sort((a: any, z: any) => (z.score ?? -1) - (a.score ?? -1)).slice(0, 3).map((c: any) => c.symbol);
      const liquid = [...e.rows.values()].filter((r) => e.liquid.has(r.s) && !r.isEtf);
      const movers = liquid.filter((r) => Math.abs(r.chg ?? 0) >= 4).length;
      const setups = [...e.rows.values()].filter((r) => r.day2 && r.day2.stage !== "Day 1").length;
      const best = sectors.slice().sort((a: any, z: any) => (z.chg ?? -99) - (a.chg ?? -99))[0];
      const tone = bias?.includes("Bear") ? "Defensive tone" : bias?.includes("Bull") ? "Constructive tone" : "Mixed tone";
      const summary = bias
        ? `${tone} — breadth leans ${b.advancers >= b.decliners ? "positive" : "negative"} (${(b.advancers >= b.decliners ? b.advancers : b.decliners).toLocaleString()} ${b.advancers >= b.decliners ? "advancing" : "declining"}).` +
          (best?.chg != null ? ` ${best.name} holding up best (${best.chg >= 0 ? "+" : ""}${best.chg.toFixed(2)}%).` : "") +
          (bias.includes("Bear") ? " Stay cautious into the next session." : bias.includes("Bull") ? " Look for continuation over prior-day highs." : " Be selective — wait for levels to break.")
        : "Waiting for market data…";
      const since = newsSince(e);
      return {
        name: u.name, summary, activeSetups: setups, movers,
        bias, focus, breadth: { ...b, buckets: BUCKETS },
        best: {
          breakdowns: liquid.filter((r) => r.tags.includes("Below PDL")).length,
          coils: liquid.filter((r) => r.tags.includes("Inside Day")).length,
          breakouts: liquid.filter((r) => r.tags.includes("Above PDH")).length,
        },
        sectors: sectors.sort((a: any, z: any) => (z.chg ?? -99) - (a.chg ?? -99)),
        news: e.news.filter((n) => n.ts >= since).slice(0, 40).map((n) => ({
          ...n, sentiment: sentiment(row(n.symbols[0])?.chg ?? null),
        })),
      };
    },

    // ---------------------------------------------------------------- News
    "GET /api/news": (q: Q) => {
      const since = num(q, "since", 0) || newsSince(e);
      const items = e.news.filter((n) => n.ts >= since);
      const sess = (n: NewsItem) => {
        const m = et(n.ts).min;
        return m >= 240 && m < 570 ? "pre" : m >= 570 && m < 960 ? "regular" : m >= 960 && m < 1200 ? "after" : "overnight";
      };
      const decorated = items.map((n) => {
        const r = row(n.symbols[0]);
        return { ...n, session: sess(n), price: r?.price ?? null, chg: r?.chg ?? null, onWatch: n.symbols.some((s) => watch.includes(s)), reaction: reaction(e, n) };
      });
      const sessionCounts = { all: decorated.length, pre: 0, regular: 0, after: 0, overnight: 0 } as Record<string, number>;
      for (const d of decorated) sessionCounts[d.session]++;
      const s = q.get("session") || "all";
      let list = decorated.filter((d) => s === "all" || d.session === s);
      const catCounts: Record<string, number> = {};
      for (const d of list) catCounts[d.category] = (catCounts[d.category] || 0) + 1;
      const cat = q.get("cat");
      if (cat && cat !== "All") list = list.filter((d) => d.category === cat);
      if (q.get("moved") === "1") list = list.filter((d) => Math.abs(d.reaction.move ?? 0) >= 2);
      if (q.get("high") === "1") list = list.filter((d) => d.reaction.label === "HIGH");
      if (q.get("watch") === "1") list = list.filter((d) => d.onWatch);
      const sort = q.get("sort") || "newest";
      list.sort((a, b) => sort === "reaction" ? Math.abs(b.reaction.move ?? 0) - Math.abs(a.reaction.move ?? 0) : sort === "oldest" ? a.ts - b.ts : b.ts - a.ts);

      const withMove = decorated.filter((d) => d.reaction.move != null);
      const top = [...withMove].sort((a, b) => (b.reaction.move as number) - (a.reaction.move as number));
      const legal = decorated.filter((d) => d.category === "Legal");
      const tickerCounts = new Map<string, number>();
      for (const d of decorated) for (const sym of d.symbols.slice(0, 1)) tickerCounts.set(sym, (tickerCounts.get(sym) || 0) + 1);
      const tickers = [...tickerCounts].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([sym, n]) => ({ s: sym, n, chg: row(sym)?.chg ?? null }));
      const sources = new Map<string, number>();
      for (const d of decorated) sources.set(d.source, (sources.get(d.source) || 0) + 1);
      const big = top.filter((d) => Math.abs(d.reaction.move as number) >= 2).slice(0, 2);
      const digest = big.length
        ? `The tradeable news is concentrated in ${big.map((d) => `${d.symbols[0]} (${d.category.toLowerCase()}, ${(d.reaction.move as number) >= 0 ? "+" : ""}${(d.reaction.move as number).toFixed(1)}%)`).join(" and ")}. Filter to "Moved over 2%" to skip the noise.`
        : decorated.length ? "Nothing in today's news has moved a stock 2% yet — mostly noise so far." : "No stories yet today.";
      return {
        items: list.slice(0, num(q, "limit", 250)), showing: list.length, total: decorated.length, sessionCounts, catCounts,
        summary: {
          biggest: top[0] && { s: top[0].symbols[0], move: top[0].reaction.move, category: top[0].category },
          drop: top[top.length - 1] && (top[top.length - 1].reaction.move as number) < 0 ? { s: top[top.length - 1].symbols[0], move: top[top.length - 1].reaction.move, category: top[top.length - 1].category } : null,
          high: decorated.filter((d) => d.reaction.label === "HIGH").length,
          onWatch: decorated.filter((d) => d.onWatch).length,
          legal: legal.length, legalNoMove: legal.filter((d) => d.reaction.label === "NO MOVE YET").length,
          developing: tickers[0] ?? null,
        },
        tickers, digest, sources: [...sources].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n })),
      };
    },

    // ---------------------------------------------------------------- Form 4
    "GET /api/form4": (q: Q) => {
      const all = e.filings;
      const counts = { acquired: all.filter((f) => f.ad === "A").length, bought: all.filter((f) => f.hasP).length, disposed: all.filter((f) => f.ad === "D").length, all: all.length };
      const tab = q.get("tab") || "acquired";
      const list = all.filter((f) => tab === "acquired" ? f.ad === "A" : tab === "bought" ? f.hasP : tab === "disposed" ? f.ad === "D" : true);
      const buys = all.filter((f) => f.hasP), sales = all.filter((f) => f.hasS);
      const bigBuy = [...buys].sort((a, b) => b.pValue - a.pValue)[0];
      const bigSale = [...sales].sort((a, b) => b.sValue - a.sValue)[0];
      const weekAgo = Date.now() - 7 * 86400_000;
      const byTicker = new Map<string, { value: number; insiders: Set<string> }>();
      for (const f of buys) {
        const x = byTicker.get(f.ticker) || { value: 0, insiders: new Set() };
        x.value += f.pValue;
        if (f.filedAt >= weekAgo) x.insiders.add(f.insider);
        byTicker.set(f.ticker, x);
      }
      const clusters = [...byTicker].filter(([, x]) => x.insiders.size >= 2).map(([s, x]) => ({ s, n: x.insiders.size, names: [...x.insiders].slice(0, 3) }));
      const who: Record<string, number> = { Director: 0, Officer: 0, "10% owner": 0, Other: 0 };
      for (const f of buys) who[f.roleGroup]++;
      const days = new Map<string, any[]>();
      for (const f of list.slice(0, num(q, "limit", 300))) {
        const d = et(f.filedAt).date;
        const r = row(f.ticker);
        const arr = days.get(d) || [];
        arr.push({ ...f, price: r?.price ?? null, tags: r?.tags.filter((t) => t !== "News") ?? [], pdh: r?.pdh ?? null, pdl: r?.pdl ?? null, hasNews: !!r?.newsCount });
        days.set(d, arr);
      }
      return {
        counts, showing: list.length, total: all.length,
        groups: [...days].map(([date, items]) => ({ date, label: date === et(Date.now()).date ? "TODAY" : shortDate(date).toUpperCase(), items })),
        summary: {
          bigBuy: bigBuy && { s: bigBuy.ticker, value: bigBuy.pValue, role: bigBuy.role },
          bigSale: bigSale && { s: bigSale.ticker, value: bigSale.sValue, role: bigSale.role },
          buys: buys.length, buyValue: buys.reduce((a, f) => a + f.pValue, 0),
          sales: sales.length, saleValue: sales.reduce((a, f) => a + f.sValue, 0),
          cluster: clusters[0] ?? null, clusters: clusters.length,
          onWatch: all.filter((f) => watch.includes(f.ticker)).length,
        },
        mostBought: [...byTicker].sort((a, b) => b[1].value - a[1].value).slice(0, 8).map(([s, x]) => ({ s, value: x.value, insiders: x.insiders.size || 1 })),
        clusters, who, whoTotal: buys.length,
      };
    },

    // ---------------------------------------------------------------- ticker drawer
    "GET /api/ticker": (q: Q) => {
      const s = (q.get("symbol") || "").toUpperCase();
      return {
        row: row(s), name: e.assets.get(s)?.name ?? s,
        news: (e.newsBySymbol.get(s) || []).slice(0, 25),
        filings: e.filings.filter((f) => f.ticker === s).slice(0, 20),
        onWatch: watch.includes(s),
      };
    },
    "GET /api/bars": async (q: Q) => {
      const s = (q.get("symbol") || "").toUpperCase();
      const tf = q.get("tf") || "5m";
      if (!e.provider || !e.current) return { bars: [], levels: null };
      const r = row(s);
      const levels = r && { pdh: r.pdh, pdl: r.pdl, pmh: r.pmh, pml: r.pml, ema8: r.ema8 };
      if (tf === "1D") {
        const d = e.daily.get(s);
        const bars = d ? [...d.bars] : [];
        const today = e.todayDaily.get(s);
        if (today) bars.push(today);
        return { bars, levels };
      }
      const map = { "1m": "1Min", "5m": "5Min", "15m": "15Min" } as const;
      const start = new Date(etToUtc(e.prev ?? e.current, 4 * 60));
      const bars = await e.provider.getRecentBars(s, map[tf as keyof typeof map] ?? "5Min", start);
      return { bars, levels };
    },

    // ---------------------------------------------------------------- user data
    "GET /api/me": () => ({ id: u.id, email: u.email, displayName: u.name }),
    "POST /api/me": async (_q: Q, body: any) => {
      const name = String(body.displayName || "").trim().slice(0, 32);
      if (!name) throw new Error("Name can't be empty");
      await e.store.renameUser(u.id, name);
      await e.reloadUser();
      return { ok: true };
    },
    "GET /api/watchlist": () => ({
      symbols: watch, rows: watch.map((s) => row(s) ?? { s }),
      alerts: myAlerts, suggested: myPicks.filter((p) => !watch.includes(p.symbol)),
    }),
    "POST /api/watchlist": async (_q: Q, body: any) => {
      const s = String(body.symbol || "").toUpperCase();
      if (!/^[A-Z]{1,5}$/.test(s)) throw new Error("bad symbol");
      if (body.remove) await e.store.removeWatch(u.id, s); else await e.store.addWatch(u.id, s);
      await e.reloadUser();
      return { ok: true };
    },
    "GET /api/picks": () => ({ picks: myPicks.map((p) => ({ ...p, row: row(p.symbol) })) }),
    "POST /api/picks": async (_q: Q, body: any) => {
      if (body.delete) await e.store.deletePick(u.id, Number(body.delete));
      else {
        const s = String(body.symbol || "").toUpperCase();
        if (!/^[A-Z]{1,5}$/.test(s)) throw new Error("bad symbol");
        await e.store.savePick({
          id: body.id ? Number(body.id) : undefined, userId: u.id, symbol: s, trend: body.trend === "Bearish" ? "Bearish" : "Bullish",
          setup: String(body.setup || "").slice(0, 80), notes: String(body.notes || "").slice(0, 500),
          confidence: body.confidence === "high" ? "high" : "normal",
        });
      }
      await e.reloadUser();
      return { ok: true };
    },
    "POST /api/alerts": async (_q: Q, body: any) => {
      if (body.delete) await e.store.deleteAlert(u.id, Number(body.delete));
      else if (body.clearAll) for (const a of myAlerts) await e.store.deleteAlert(u.id, a.id);
      else {
        const s = String(body.symbol || "").toUpperCase();
        const price = Number(body.price);
        if (!/^[A-Z]{1,5}$/.test(s) || !(price > 0)) throw new Error("bad alert");
        await e.store.addAlert(u.id, s, body.direction === "below" ? "below" : "above", price);
      }
      await e.reloadUser();
      return { ok: true };
    },
    "GET /api/chat": async (q: Q) => ({ messages: await e.store.chat(q.get("channel") || "general") }),
    "POST /api/chat": async (_q: Q, body: any) => {
      const channel = ["general", "setups", "alerts"].includes(body.channel) ? body.channel : "general";
      const text = String(body.body || "").trim().slice(0, 1000);
      if (!text) throw new Error("empty message");
      const msg = await e.store.addChat(channel, u.name, text, !!body.isAlert);
      e.emit({ type: "chat", message: msg });
      if (msg.isAlert) e.emit({ type: "toast", kind: "chat", ts: msg.createdAt, title: `#${channel} alert`, body: text });
      return { ok: true };
    },
  } as Record<string, (q: Q, body?: any) => any>;
}

const INDEX_LIKE = new Set(["SPY", "QQQ", "IWM", "DIA"]);

// GET answers are cached until the data they come from changes (the version counters), so several
// open tabs or people cost one computation. Answers are gzipped and numbers rounded to 6 significant
// digits (floating-point noise like 5.124563716266354 made responses several times bigger).
const cache = new Map<string, { body: Buffer; gz: Buffer }>();
const round = (_k: string, v: unknown) => (typeof v === "number" && !Number.isInteger(v) && isFinite(v) ? Number(v.toPrecision(6)) : v);

/** tiny router used by server.ts */
export async function handleApi(e: Engine, u: User, req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url || "/", "http://x");
  const h = handlers(e, u)[`${req.method} ${url.pathname}`];
  if (!h) {
    res.writeHead(404, { "content-type": "application/json" }).end('{"error":"not found"}');
    return;
  }
  const gzipOk = /\bgzip\b/.test(String(req.headers["accept-encoding"] || ""));
  const send = (c: { body: Buffer; gz: Buffer }) => {
    const headers: Record<string, string> = { "content-type": "application/json", "cache-control": "no-store", vary: "accept-encoding" };
    if (gzipOk) headers["content-encoding"] = "gzip";
    res.writeHead(200, headers).end(gzipOk ? c.gz : c.body);
  };
  const key = req.method === "GET" && !NO_CACHE.has(url.pathname) ? `${u.id}|${url.pathname}${url.search}|${JSON.stringify(e.versions)}` : null;
  const hit = key ? cache.get(key) : undefined;
  if (hit) return send(hit);
  try {
    let body: any = {};
    if (req.method === "POST") {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
    }
    const out = await h(url.searchParams, body);
    const raw = Buffer.from(JSON.stringify(out, round));
    const entry = { body: raw, gz: gzipSync(raw, { level: 6 }) };
    if (key) {
      if (cache.size > 300) cache.clear();
      cache.set(key, entry);
    }
    send(entry);
  } catch (err: any) {
    res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ error: err?.message || "error" }));
  }
}
// answers that change without a version bump (live chart bars, status, search, chat)
const NO_CACHE = new Set(["/api/bars", "/api/status", "/api/search", "/api/chat", "/api/health", "/api/ticker"]);
