// The data engine: pulls market data, news and filings, computes every metric and keeps the
// latest "row" for every stock in memory. The web pages read from here through worker/api.ts,
// and changes are pushed to browsers over the WebSocket (server.ts).
import type { Bar, Filing, IndexQuote, MarketState, NewsItem, Pick, PriceAlert, ProviderInfo, Row, ServerPush, User } from "../lib/types";
import { SETTINGS } from "../config/settings";
import { SECTOR_ETFS, INDEX_SYMBOLS } from "../config/sectors";
import { Store } from "./db";
import { makeFinnhub, makeProvider } from "./providers";
import type { Asset, MarketDataProvider, RawNews, Session } from "./providers/types";
import { NotSupported } from "./providers/types";
import { FinnhubClient } from "./providers/finnhub";
import { latestForm4, fetchForm4, secReady, sharesOutstanding, type ParsedFiling } from "./providers/sec";
import { fetchRss, RSS_FEEDS } from "./providers/rss";
import { spdrHoldings } from "./providers/holdings";
import { pct, ema, emaStatus, tagsFor, avgVolume } from "./metrics/core";
import { sessionRanges, slotOf, SLOTS, type SessionRanges } from "./metrics/sessions";
import { averageProfile, rvolAtMinute, rvolFromCurveAt, marketCurve } from "./metrics/rvol";
import { trackDay2, type Day2 } from "./metrics/day2";
import { classify, isWiim, dedupeKey } from "./metrics/news";
import { et, etToUtc, addDays, OPEN, CLOSE, AH_END, PRE_START } from "./metrics/time";
import { log, sleep } from "./util";

type Px = { price: number; ts: number };
type Intraday = { today: SessionRanges; prevHigh: number | null; prevLow: number | null; sparkT: number[] };
type Status = { ok: boolean; at: number; msg: string };

export class Engine {
  store = new Store();
  finnhub: FinnhubClient | null = makeFinnhub();
  provider: MarketDataProvider | null;
  providerProblem: string | null;

  assets = new Map<string, Asset>();
  universe: string[] = [];
  liquid = new Set<string>();
  sessions: Session[] = [];
  current: string | null = null; // ET date of the session we're showing ("today")
  prev: string | null = null;

  daily = new Map<string, { bars: Bar[]; dates: string[] }>(); // completed sessions up to `prev`
  todayDaily = new Map<string, Bar>(); // today's full-market daily bar (15 min behind on the free plan)
  intraday = new Map<string, Intraday>();
  volProfile = new Map<string, number[]>();
  curve: number[] | null = null;
  dataEndTs = 0; // full-market data is complete up to this time

  live = new Map<string, Px>();
  delayed = new Map<string, Px>();
  ticks = new Map<string, Px>();
  mcap = new Map<string, number | null>();   // from Finnhub (most accurate, liquid names only)
  shares = new Map<string, number>();       // shares outstanding from SEC filings (everyone else)
  holdings = new Map<string, string[]>();
  themesOf = new Map<string, string[]>();
  sectorOf = new Map<string, string>();

  rows = new Map<string, Row>();
  day2 = new Map<string, Day2>();
  news: NewsItem[] = [];
  private newsIds = new Set<string>();
  private newsKeys = new Set<string>();
  newsBySymbol = new Map<string, NewsItem[]>();
  filings: ParsedFiling[] = [];
  private filingIds = new Set<string>();

  // Everyone's lists, combined: the engine streams and watches news for all of them.
  // Each user only ever sees their own (watchOf / picksOf / alertsOf).
  users = new Map<number, User>();
  watchBy = new Map<number, string[]>();
  watch: string[] = [];
  picks: Pick[] = [];
  alerts: PriceAlert[] = [];
  watchOf(uid: number) { return this.watchBy.get(uid) ?? []; }
  picksOf(uid: number) { return this.picks.filter((p) => p.userId === uid); }
  alertsOf(uid: number) { return this.alerts.filter((a) => a.userId === uid); }

  versions: Record<string, number> = { market: 0, news: 0, form4: 0, user: 0 };
  status: Record<string, Status> = {};
  state: MarketState = "closed";
  private listeners = new Set<(m: ServerPush) => void>();
  private stream: { setSymbols(s: string[]): void; close(): void } | null = null;
  private recomputeTimer: NodeJS.Timeout | null = null;
  private lastIndicesSent = "";
  private bootedAt = Date.now();

  constructor() {
    const p = makeProvider(this.finnhub);
    this.provider = p.provider;
    this.providerProblem = p.problem;
  }

  // ------------------------------------------------------------------ public helpers
  on(fn: (m: ServerPush) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit(m: ServerPush) {
    for (const fn of this.listeners) fn(m);
  }
  bump(key: string) {
    this.versions[key] = (this.versions[key] || 0) + 1;
    this.emit({ type: "version", key, v: this.versions[key] });
  }
  setStatus(key: string, ok: boolean, msg = "") {
    this.status[key] = { ok, at: Date.now(), msg };
  }

  providerInfo(): ProviderInfo {
    const p = this.provider;
    if (!p) return { name: "none", priceMode: "delayed", volumeMode: "delayed 15m", ok: false, message: this.providerProblem || "" };
    const ok = this.status.snapshots?.ok ?? false;
    return {
      name: p.name,
      priceMode: p.realtimeFullMarket || this.live.size > 0 ? "real-time" : "delayed",
      volumeMode: p.realtimeFullMarket ? "real-time" : "delayed 15m",
      ok,
      dataAsOf: p.realtimeFullMarket ? Date.now() : this.dataEndTs || null,
      message: p.realtimeFullMarket
        ? "All exchanges, real-time"
        : "Prices: live (IEX exchange) · volume & levels: full market, 15 min behind",
    };
  }

  indices(): IndexQuote[] {
    return INDEX_SYMBOLS.map((s) => {
      const r = this.rows.get(s);
      return { s, price: r?.price ?? null, chg: r?.chg ?? null };
    });
  }

  // ------------------------------------------------------------------ boot
  async start() {
    await this.store.init();
    await this.loadUsers();
    for (const [s, p] of await this.store.profiles()) this.mcap.set(s, p.mcap);
    for (const n of await this.store.recentNews(Date.now() - 4 * 86400_000)) this.addNews(n, false);
    for (const f of (await this.store.recentFilings(Date.now() - 8 * 86400_000)) as ParsedFiling[]) this.addFiling(f);
    this.buildThemeMaps();
    log("engine", `storage: ${this.store.persistent ? "persistent" : "TEMPORARY (add Turso keys on Render)"}`);

    this.loop("clock", 30_000, () => this.refreshCalendar());
    this.loop("sec", 60_000, () => this.pollSec(), 5_000);
    this.loop("rss", 120_000, () => this.pollRss(), 3_000);
    if (this.finnhub) this.loop("finnhub-news", 180_000, () => this.pollFinnhubNews(), 8_000);
    this.loop("holdings", 6 * 3600_000, () => this.loadHoldings(), 2_000);

    if (!this.provider) {
      log("engine", this.providerProblem);
      this.setStatus("snapshots", false, this.providerProblem || "no provider");
      return;
    }
    if (this.provider.getNews) this.loop("news", 30_000, () => this.pollProviderNews(), 4_000);
    this.bootMarket().catch((e) => log("engine", "boot failed:", e.message));
  }

  private loop(name: string, every: number, fn: () => Promise<void>, firstDelay = 0) {
    const run = async () => {
      try {
        await fn();
      } catch (e: any) {
        this.setStatus(name, false, e?.message || String(e));
        log(name, "error:", e?.message || e);
      }
      setTimeout(run, every);
    };
    setTimeout(run, firstDelay);
  }

  private async bootMarket() {
    const p = this.provider!;
    await this.refreshCalendar();
    const assets = await p.listAssets();
    for (const a of assets) this.assets.set(a.symbol, a);
    for (const s of [...INDEX_SYMBOLS, ...SECTOR_ETFS.map((e) => e.symbol)])
      if (!this.assets.has(s)) this.assets.set(s, { symbol: s, name: s, exchange: "ARCA", isEtf: true });
    this.universe = [...this.assets.keys()];
    this.setStatus("assets", true, `${this.universe.length} symbols`);
    log("engine", `universe: ${this.universe.length} symbols`);

    // fast first paint: prices first, then history, then intraday detail
    await this.pollLive().catch((e) => log("live", e.message));
    await this.loadHistory();
    this.loop("live", 20_000, () => this.pollLive(), 20_000);
    this.loop("delayed", 60_000, () => this.pollDelayed());
    this.loop("intraday", 5 * 60_000, () => this.pollIntraday(), 1_000);
    this.loop("profiles", 3600_000, () => this.buildVolumeProfiles(), 60_000);
    if (this.finnhub) this.loop("mcap", 10 * 60_000, () => this.fillMarketCaps(), 30_000);
    if (secReady()) this.loop("shares", 12 * 3600_000, () => this.loadShares());
    this.startStream();
    this.loop("session-check", 60_000, async () => {
      const before = this.current;
      await this.refreshCalendar();
      if (before && this.current !== before) {
        log("engine", `new session ${this.current} — reloading history`);
        this.intraday.clear();
        this.volProfile.clear();
        await this.loadHistory();
        await this.buildVolumeProfiles();
      }
    }, 60_000);
  }

  // ------------------------------------------------------------------ calendar & market state
  async refreshCalendar() {
    const today = et(Date.now()).date;
    if (this.provider?.getCalendar && (!this.sessions.length || !this.sessions.some((s) => s.date >= today))) {
      this.sessions = await this.provider.getCalendar(addDays(today, -120), addDays(today, 10));
    }
    if (!this.sessions.length) {
      // no calendar from the provider: weekdays only (exchange holidays unknown)
      const out: Session[] = [];
      for (let i = -120; i <= 10; i++) {
        const d = addDays(today, i);
        const wd = new Date(d + "T12:00:00Z").getUTCDay();
        if (wd > 0 && wd < 6) out.push({ date: d, open: "09:30", close: "16:00" });
      }
      this.sessions = out;
    }
    const nowEt = et(Date.now());
    const past = this.sessions.filter((s) => s.date < nowEt.date || (s.date === nowEt.date && nowEt.min >= PRE_START));
    this.current = past[past.length - 1]?.date ?? null;
    this.prev = past[past.length - 2]?.date ?? null;

    const todays = this.sessions.find((s) => s.date === nowEt.date);
    const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
    let st: MarketState = "closed";
    if (todays) {
      const o = toMin(todays.open), c = toMin(todays.close);
      if (nowEt.min >= PRE_START && nowEt.min < o) st = "pre";
      else if (nowEt.min >= o && nowEt.min < c) st = "open";
      else if (nowEt.min >= c && nowEt.min < AH_END) st = "after";
    }
    if (st !== this.state) {
      this.state = st;
      this.emit({ type: "state", state: st, provider: this.providerInfo() });
    }
    this.setStatus("clock", true, `session ${this.current} (prev ${this.prev})`);
  }

  // ------------------------------------------------------------------ market data loops
  private async loadHistory() {
    if (!this.current || !this.prev) return;
    const p = this.provider!;
    const start = new Date(etToUtc(addDays(this.current, -75), 0));
    log("history", `loading daily bars for ${this.universe.length} symbols…`);
    const t0 = Date.now();
    const daily = new Map<string, { bars: Bar[]; dates: string[] }>();
    const today = new Map<string, Bar>();
    await p.getBars(this.universe, "1Day", start, undefined, (page) => {
      for (const [s, bars] of page) {
        const d = daily.get(s) || { bars: [], dates: [] };
        for (const b of bars) {
          const date = et(b.t).date;
          if (date === this.current) today.set(s, b);
          else if (date <= this.prev!) { d.bars.push(b); d.dates.push(date); }
        }
        daily.set(s, d);
      }
    });
    for (const d of daily.values()) {
      if (d.bars.length > 45) { d.bars = d.bars.slice(-45); d.dates = d.dates.slice(-45); }
    }
    this.daily = daily;
    for (const [s, b] of today) this.todayDaily.set(s, b);
    this.liquid = new Set(
      [...daily].filter(([, d]) => {
        const last = d.bars[d.bars.length - 1];
        const adv = avgVolume(d.bars, 30);
        return last && last.c >= SETTINGS.liquidMinPrice && adv != null && adv >= SETTINGS.liquidMinAdv;
      }).map(([s]) => s)
    );
    for (const s of [...INDEX_SYMBOLS, ...SECTOR_ETFS.map((e) => e.symbol), ...this.watch, ...this.picks.map((x) => x.symbol)])
      if (this.assets.has(s)) this.liquid.add(s);
    this.setStatus("history", true, `${daily.size} symbols, ${this.liquid.size} liquid · ${Math.round((Date.now() - t0) / 1000)}s`);
    log("history", this.status.history.msg);
    this.scheduleRecompute();
  }

  private async pollLive() {
    const snaps = await this.provider!.getSnapshot(this.universe, "live");
    for (const [s, v] of snaps) {
      if (v.price != null && v.priceTs != null) this.live.set(s, { price: v.price, ts: v.priceTs });
      // on a real-time plan the live snapshot also carries today's full-market daily bar
      if (this.provider!.realtimeFullMarket && v.day && et(v.day.t).date === this.current) this.todayDaily.set(s, v.day);
    }
    this.setStatus("snapshots", true, `${snaps.size} live prices`);
    this.scheduleRecompute();
  }

  private delayedMode: "snapshot" | "bars" = "snapshot";
  private lastBarsFallback = 0;
  private async pollDelayed() {
    if (this.provider!.realtimeFullMarket || !this.current) return;
    if (this.delayedMode === "snapshot") {
      try {
        const snaps = await this.provider!.getSnapshot(this.universe, "delayed");
        for (const [s, v] of snaps) {
          if (v.price != null && v.priceTs != null) this.delayed.set(s, { price: v.price, ts: v.priceTs });
          if (v.day && et(v.day.t).date === this.current) this.todayDaily.set(s, v.day);
        }
        this.dataEndTs = Date.now() - 15 * 60_000;
        this.setStatus("delayed", true, `${snaps.size} full-market snapshots (15 min behind)`);
        this.scheduleRecompute();
        return;
      } catch (e) {
        if (!(e instanceof NotSupported)) throw e;
        this.delayedMode = "bars";
      }
    }
    // fallback: today's daily bar from 15-min-old full-market bars, every 3 minutes
    if (Date.now() - this.lastBarsFallback < 3 * 60_000) return;
    this.lastBarsFallback = Date.now();
    const start = new Date(etToUtc(this.current, 0));
    const bars = await this.provider!.getBars(this.universe, "1Day", start);
    for (const [s, arr] of bars) {
      const b = arr[arr.length - 1];
      if (b && et(b.t).date === this.current) {
        this.todayDaily.set(s, b);
        this.delayed.set(s, { price: b.c, ts: Date.now() - 16 * 60_000 });
      }
    }
    this.dataEndTs = Date.now() - 16 * 60_000;
    this.setStatus("delayed", true, `${bars.size} full-market daily bars (15 min behind)`);
    this.scheduleRecompute();
  }

  // yesterday's regular-session high/low (PDH/PDL), fetched once per session in 30-min bars
  private prevLevels = new Map<string, { h: number | null; l: number | null }>();
  private prevLevelsFor = "";

  private async pollIntraday() {
    if (!this.current || !this.prev || !this.liquid.size) return;
    const symbols = [...this.liquid];
    if (this.prevLevelsFor !== this.prev) {
      const prevBars = await this.provider!.getBars(symbols, "30Min", new Date(etToUtc(this.prev, OPEN)), new Date(etToUtc(this.prev, CLOSE)));
      this.prevLevels = new Map();
      for (const [s, bars] of prevBars) {
        const r = sessionRanges(bars, this.prev);
        this.prevLevels.set(s, { h: r.regHigh, l: r.regLow });
      }
      this.prevLevelsFor = this.prev;
    }
    // today in 5-minute bars, so volume-by-time and levels are at most ~20 minutes old on the free plan
    const end = this.provider!.realtimeFullMarket ? Date.now() : Date.now() - 16 * 60_000;
    const startToday = etToUtc(this.current, PRE_START);
    const raw = end > startToday ? await this.provider!.getBars(symbols, "5Min", new Date(startToday)) : new Map<string, Bar[]>();
    for (const s of new Set([...raw.keys(), ...this.prevLevels.keys()])) {
      // drop the still-forming last bar so volume is only counted for finished 5 minutes
      const done = (raw.get(s) ?? []).filter((b) => b.t + 5 * 60_000 <= end);
      const today = sessionRanges(done, this.current, 5);
      const sparkT = done.filter((b) => { const e = et(b.t); return e.date === this.current && e.min >= PRE_START && e.min < AH_END; }).map((b) => b.t);
      const pl = this.prevLevels.get(s);
      this.intraday.set(s, { today, prevHigh: pl?.h ?? null, prevLow: pl?.l ?? null, sparkT });
    }
    this.dataEndTs = Math.max(this.dataEndTs, end);
    this.setStatus("intraday", true, `${raw.size} symbols · 5-min bars`);
    this.scheduleRecompute();
  }

  /** builds each liquid stock's average cumulative volume by half-hour over the last 20 sessions */
  private async buildVolumeProfiles() {
    if (!this.current || this.volProfile.size) return;
    const done = this.sessions.filter((s) => s.date < this.current!);
    if (done.length < 21) return;
    const from = done[done.length - 20].date;
    const start = new Date(etToUtc(from, PRE_START));
    const end = new Date(etToUtc(this.prev!, AH_END));
    const perDay = new Map<string, Map<string, number[]>>();
    const t0 = Date.now();
    await this.provider!.getBars([...this.liquid], "30Min", start, end, (page) => {
      for (const [s, bars] of page) {
        let days = perDay.get(s);
        if (!days) perDay.set(s, (days = new Map()));
        for (const b of bars) {
          const e = et(b.t);
          if (e.min < PRE_START || e.min >= AH_END) continue;
          let slots = days.get(e.date);
          if (!slots) days.set(e.date, (slots = new Array(SLOTS).fill(0)));
          slots[slotOf(e.min)] += b.v;
        }
      }
    });
    const sample: number[][] = [];
    for (const [s, days] of perDay) {
      const cum = [...days.values()].map((slots) => { let r = 0; return slots.map((v) => (r += v)); });
      const prof = averageProfile(cum);
      if (prof) { this.volProfile.set(s, prof); if (sample.length < 800) sample.push(prof); }
    }
    this.curve = marketCurve(sample);
    this.setStatus("profiles", true, `${this.volProfile.size} volume profiles · ${Math.round((Date.now() - t0) / 1000)}s`);
    log("profiles", this.status.profiles.msg);
    this.scheduleRecompute();
  }

  private startStream() {
    const p = this.provider!;
    const symbols = () => [...new Set([...INDEX_SYMBOLS, ...this.watch, ...this.picks.map((x) => x.symbol), ...this.alerts.filter((a) => !a.triggeredAt).map((a) => a.symbol)])];
    const onTick = (t: { s: string; p: number; t: number }) => {
      this.ticks.set(t.s, { price: t.p, ts: t.t });
      this.tickUpdate(t.s);
    };
    // Finnhub's free stream (50 symbols) if there's a key, otherwise Alpaca's (30 symbols, IEX)
    if (this.finnhub) this.stream = this.finnhub.streamTrades(symbols(), onTick);
    else if (p.streamTrades) this.stream = p.streamTrades(symbols(), onTick);
    this.resubscribe = () => this.stream?.setSymbols(symbols());
  }
  resubscribe: () => void = () => {};

  private tickTimer: NodeJS.Timeout | null = null;
  private tickUpdate(s: string) {
    const r = this.rows.get(s);
    const t = this.ticks.get(s);
    if (r && t && t.ts >= (this.priceTs.get(s) ?? 0)) {
      r.price = t.price;
      r.priceSrc = "live";
      r.chg = pct(t.price, r.prevClose);
    }
    this.checkAlerts(s);
    if (!this.tickTimer)
      this.tickTimer = setTimeout(() => {
        this.tickTimer = null;
        this.sendIndices();
      }, 1000);
  }

  private sendIndices() {
    const idx = this.indices();
    const key = JSON.stringify(idx);
    if (key !== this.lastIndicesSent) {
      this.lastIndicesSent = key;
      this.emit({ type: "indices", indices: idx });
    }
  }

  // ------------------------------------------------------------------ the per-stock math
  private priceTs = new Map<string, number>();
  private lastMarketBump = 0;

  // Recomputing all ~11k rows is the heaviest job here. Render's free plan has a small slice of a CPU,
  // so it runs at most every 5 s, never overlaps itself, and yields in batches so pages stay responsive.
  private recomputing = false;
  private recomputeAgain = false;
  private lastRecompute = 0;
  scheduleRecompute() {
    if (this.recomputing) { this.recomputeAgain = true; return; }
    if (this.recomputeTimer) return;
    const wait = Math.max(1500, this.lastRecompute + 5000 - Date.now());
    this.recomputeTimer = setTimeout(async () => {
      this.recomputeTimer = null;
      this.recomputing = true;
      try {
        await this.recompute();
      } catch (e: any) {
        log("recompute", e.stack || e.message);
      } finally {
        this.recomputing = false;
        this.lastRecompute = Date.now();
        if (this.recomputeAgain) { this.recomputeAgain = false; this.scheduleRecompute(); }
      }
    }, wait);
  }

  // tell browsers to refetch market data at most every 8 s
  private bumpTimer: NodeJS.Timeout | null = null;
  private bumpMarketSoon() {
    const wait = this.lastMarketBump + 8000 - Date.now();
    if (wait <= 0) { this.lastMarketBump = Date.now(); this.bump("market"); return; }
    if (!this.bumpTimer) this.bumpTimer = setTimeout(() => { this.bumpTimer = null; this.bumpMarketSoon(); }, wait);
  }

  private dataSlot(): number {
    if (!this.current) return -1;
    const end = this.provider?.realtimeFullMarket ? Date.now() : this.dataEndTs || Date.now() - 16 * 60_000;
    const e = et(end);
    if (e.date !== this.current) return e.date > this.current ? SLOTS - 1 : -1;
    return Math.max(-1, Math.min(SLOTS - 1, slotOf(e.min) - 1));
  }

  private sentAsOf = 0;
  async recompute() {
    if (!this.current) return;
    if (this.dataEndTs - this.sentAsOf >= 60_000) {
      this.sentAsOf = this.dataEndTs;
      this.emit({ type: "state", state: this.state, provider: this.providerInfo() });
    }
    const dataEnd = et(this.provider?.realtimeFullMarket ? Date.now() : this.dataEndTs || Date.now() - 16 * 60_000);
    const dataMin = dataEnd.date === this.current ? dataEnd.min : dataEnd.date > (this.current ?? "") ? AH_END : -1;
    const newsSince = this.prev ? etToUtc(this.prev, CLOSE) : Date.now() - 86400_000;
    const nowEt = et(Date.now());
    const regularNow = this.state === "open";

    let n = 0;
    for (const s of this.universe) {
      if (++n % 1000 === 0) await new Promise((r) => setImmediate(r)); // let waiting page requests through
      const a = this.assets.get(s)!;
      const hist = this.daily.get(s);
      const bars = hist?.bars ?? [];
      const last = bars[bars.length - 1];
      const td = this.todayDaily.get(s) ?? null;
      const intra = this.intraday.get(s);
      const t = intra?.today;

      // freshest price among: live stream, live snapshot (IEX), full-market (15 min behind)
      let price: number | null = null, src: Row["priceSrc"] = null, ts = 0;
      for (const [cand, kind] of [[this.ticks.get(s), "live"], [this.live.get(s), "live"], [this.delayed.get(s), "delayed"]] as const) {
        if (cand && cand.ts > ts) { price = cand.price; ts = cand.ts; src = kind; }
      }
      if (price == null && td) { price = td.c; src = "delayed"; }
      if (price == null && last) { price = last.c; src = "delayed"; }
      this.priceTs.set(s, ts);

      const prevClose = last?.c ?? null;
      const pdh = intra?.prevHigh ?? last?.h ?? null;
      const pdl = intra?.prevLow ?? last?.l ?? null;
      const open = t?.regOpen ?? (td && td.o ? td.o : null);
      let dayHigh = t?.regHigh ?? td?.h ?? null;
      let dayLow = t?.regLow ?? td?.l ?? null;
      if (regularNow && price != null && src === "live" && dayHigh != null && dayLow != null) {
        dayHigh = Math.max(dayHigh, price);
        dayLow = Math.min(dayLow, price);
      }
      const vol = td?.v ?? (t && t.lastSlot >= 0 ? t.cumVolBySlot[SLOTS - 1] : null);
      const adv = avgVolume(bars, 30);

      // RVOL = volume so far ÷ this stock's usual volume by the same minute (see metrics/rvol.ts)
      let rvol: number | null = null;
      if (t && t.endMin > PRE_START) {
        rvol = rvolAtMinute(t.totalVol, this.volProfile.get(s) ?? null, t.endMin) ?? rvolFromCurveAt(t.totalVol, adv, this.curve, t.endMin);
      } else if (vol != null && dataMin > PRE_START) {
        rvol = rvolFromCurveAt(vol, adv, this.curve, dataMin);
      }

      const chg = pct(price, prevClose);
      const pmPct = this.state === "pre" ? chg : t?.pmh != null && t.regOpen != null ? pct(t.regOpen, prevClose) : null;
      const regClose = t?.regClose ?? null;
      const ahRef = this.state === "after" && src === "live" ? price : t?.ahLast ?? null;
      const ahPct = regClose != null && (nowEt.min >= CLOSE || this.state !== "open") ? pct(ahRef, regClose) : null;
      const gap = open != null && t?.regOpen != null ? pct(open, prevClose) : this.state === "pre" ? chg : td ? pct(td.o, prevClose) : null;

      const closes = bars.map((b) => b.c);
      if (price != null) closes.push(price);
      const e8 = ema(closes.slice(-40), 8);
      const d2 = this.liquid.has(s) && hist
        ? trackDay2(bars, hist.dates, { price, high: dayHigh, low: dayLow, vol, date: this.current }, { movePct: SETTINGS.day1MovePct, volMult: SETTINGS.day1VolMult })
        : null;
      if (d2) this.day2.set(s, d2); else this.day2.delete(s);

      const stories = (this.newsBySymbol.get(s) || []).filter((n) => n.ts >= newsSince);
      const latest = stories[0] ?? null;
      const spark = t ? thin(t.spark, 60) : [];
      if (price != null && src === "live" && spark.length && (this.state === "open" || this.state === "pre" || this.state === "after")) spark.push(price);

      const row: Row = {
        s, name: a.name, isEtf: a.isEtf,
        price, priceSrc: src, prevClose, chg,
        chg5d: bars.length >= 5 ? pct(price, bars[bars.length - 5].c) : null,
        gap, open, dayHigh, dayLow, vol, adv,
        pctAdv: vol != null && adv ? (vol / adv) * 100 : null,
        rvol,
        pdh, pdl, pmh: t?.pmh ?? null, pml: t?.pml ?? null, pmVol: t ? t.pmVol : null, pmPct,
        ahHigh: t?.ahHigh ?? null, ahLow: t?.ahLow ?? null, ahPct, ahVol: t ? t.ahVol : null, regClose,
        orHigh: t?.orDone ? t.orHigh : null, orDist: t?.orDone ? pct(price, t.orHigh) : null,
        ema8: e8, ema: emaStatus(price, e8, SETTINGS.emaTestingPct),
        mcap: this.mcap.get(s) ?? (price != null && this.shares.has(s) ? this.shares.get(s)! * price : null),
        sector: this.sectorOf.get(s) ?? null,
        themes: this.themesOf.get(s) ?? [],
        tags: [],
        spark,
        news: latest ? { id: latest.id, ts: latest.ts, headline: latest.headline, source: latest.source, category: latest.category, wiim: latest.wiim, summary: (latest.summary || "").slice(0, 400) } : null,
        newsCount: stories.length,
        day2: d2 && d2.stage !== "Day 1"
          ? { side: d2.side, stage: d2.stage, status: d2.status, day: d2.day, triggerDate: d2.triggerDate, sinceTrigger: d2.sinceTrigger }
          : d2 ? { side: d2.side, stage: "Day 1", status: d2.status, day: 1, triggerDate: d2.triggerDate, sinceTrigger: 0 } : null,
      };
      row.tags = tagsFor({
        price, pdh, pdl, pmh: row.pmh, pml: row.pml, dayHigh, dayLow, gap, hasNews: stories.length > 0,
        largeGapPct: SETTINGS.largeGapPct, dayStage: d2?.stage === "Day 2" ? "Day 2" : d2 && d2.day >= 3 ? "Day 3+" : null,
      });
      this.rows.set(s, row);
    }

    for (const a of this.alerts) if (!a.triggeredAt) this.checkAlerts(a.symbol);
    this.sendIndices();
    this.bumpMarketSoon();
  }

  // ------------------------------------------------------------------ alerts
  private checkAlerts(symbol: string) {
    const r = this.rows.get(symbol);
    if (!r || r.price == null) return;
    for (const a of this.alerts) {
      if (a.symbol !== symbol || a.triggeredAt) continue;
      if ((a.direction === "above" && r.price >= a.price) || (a.direction === "below" && r.price <= a.price)) {
        a.triggeredAt = Date.now();
        this.store.triggerAlert(a.id).catch(() => {});
        this.emit({ type: "toast", kind: "alert", userId: a.userId, symbol, ts: Date.now(), title: `${symbol} ${a.direction} $${a.price}`, body: `${symbol} is at $${r.price.toFixed(2)}` });
        this.bump("user");
      }
    }
  }

  // ------------------------------------------------------------------ sectors & themes
  private buildThemeMaps() {
    this.themesOf.clear();
    this.sectorOf.clear();
    for (const e of SECTOR_ETFS) {
      const list = e.holdings === "spdr" ? this.holdings.get(e.symbol) ?? [] : e.holdings;
      this.holdings.set(e.symbol, list);
      for (const s of list) {
        if (e.isSector) { if (!this.sectorOf.has(s)) this.sectorOf.set(s, e.symbol); }
        else this.themesOf.set(s, [...(this.themesOf.get(s) || []), e.symbol]);
      }
    }
  }

  private async loadHoldings() {
    let ok = 0;
    for (const e of SECTOR_ETFS) {
      if (e.holdings !== "spdr") continue;
      try {
        const list = await spdrHoldings(e.symbol);
        if (list.length) { this.holdings.set(e.symbol, list); ok++; }
      } catch (err: any) {
        log("holdings", e.symbol, err.message);
      }
      await sleep(500);
    }
    this.buildThemeMaps();
    this.setStatus("holdings", ok > 0, `${ok} SPDR holdings files`);
    this.scheduleRecompute();
  }

  private async loadShares() {
    const m = await sharesOutstanding();
    if (m.size) this.shares = m;
    this.setStatus("shares", m.size > 0, `${m.size} companies' shares outstanding (SEC)`);
    this.scheduleRecompute();
  }

  private async fillMarketCaps() {
    if (!this.finnhub || !this.liquid.size) return;
    const profiles = await this.store.profiles();
    const stale = Date.now() - 14 * 86400_000;
    const todo = [...this.liquid].filter((s) => !profiles.has(s) || profiles.get(s)!.updatedAt < stale).slice(0, 250);
    for (const s of todo) {
      try {
        const p = await this.finnhub.profile(s);
        this.mcap.set(s, p.mcap);
        await this.store.saveProfile(s, p.mcap, p.industry);
      } catch (e: any) {
        if (String(e.message).includes("429")) break;
      }
      await sleep(2200); // stay under Finnhub's 60/min alongside news calls
    }
    this.setStatus("mcap", true, `${[...this.mcap.values()].filter((v) => v != null).length} market caps`);
  }

  // ------------------------------------------------------------------ news
  private addNews(n: NewsItem, fresh: boolean) {
    if (this.newsIds.has(n.id)) return false;
    const key = dedupeKey(n.headline);
    if (this.newsKeys.has(key)) return false;
    this.newsIds.add(n.id);
    this.newsKeys.add(key);
    this.news.push(n);
    for (const s of n.symbols) {
      const list = this.newsBySymbol.get(s) || [];
      list.push(n);
      list.sort((a, b) => b.ts - a.ts);
      this.newsBySymbol.set(s, list);
    }
    if (fresh && Date.now() - n.ts < 15 * 60_000) {
      for (const uid of this.users.keys()) {
        const mine = new Set([...this.watchOf(uid), ...this.picksOf(uid).map((p) => p.symbol)]);
        const hit = n.symbols.find((s) => mine.has(s));
        if (hit) this.emit({ type: "toast", kind: "catalyst", userId: uid, symbol: hit, ts: n.ts, title: hit, body: n.headline });
      }
    }
    return true;
  }

  private async ingest(raw: RawNews[], source: string) {
    const fresh: NewsItem[] = [];
    for (const r of raw) {
      if (!r.headline || !isFinite(r.ts)) continue;
      const symbols = r.symbols.filter((s) => !this.assets.size || this.assets.has(s));
      if (!symbols.length) continue;
      const age = Date.now() - r.ts;
      const base = age < 20 * 60_000 ? this.rows.get(symbols[0])?.price ?? null : null;
      const item: NewsItem = { ...r, symbols, category: classify(r.headline, r.summary), wiim: isWiim(r.headline), basePrice: base };
      if (this.addNews(item, true)) fresh.push(item);
    }
    if (fresh.length) {
      this.news.sort((a, b) => b.ts - a.ts);
      const cutoff = Date.now() - 4 * 86400_000;
      if (this.news.length > 6000) this.news = this.news.filter((n) => n.ts >= cutoff);
      await this.store.saveNews(fresh).catch((e) => log("news", "save failed", e.message));
      this.bump("news");
      this.scheduleRecompute();
    }
    this.setStatus(`news:${source}`, true, `${raw.length} fetched, ${fresh.length} new`);
  }

  private newsCursor = 0;
  private async pollProviderNews() {
    const first = this.newsCursor === 0;
    const since = first ? Date.now() - 30 * 3600_000 : this.newsCursor - 10 * 60_000;
    const raw = await this.provider!.getNews!(since, first ? 12 : 2);
    this.newsCursor = Date.now();
    await this.ingest(raw, this.provider!.name);
  }

  private async pollRss() {
    for (const f of RSS_FEEDS) await this.ingest(await fetchRss(f), f.source);
  }

  private async pollFinnhubNews() {
    const raw = await this.finnhub!.marketNews();
    const to = new Date().toISOString().slice(0, 10);
    const from = addDays(to, -2);
    for (const s of [...new Set([...this.watch, ...this.picks.map((p) => p.symbol)])].slice(0, 20)) {
      raw.push(...(await this.finnhub!.companyNews(s, from, to).catch(() => [])));
    }
    await this.ingest(raw, "Finnhub");
  }

  // ------------------------------------------------------------------ Form 4
  private addFiling(f: ParsedFiling) {
    if (this.filingIds.has(f.acc)) return false;
    this.filingIds.add(f.acc);
    this.filings.push(f);
    return true;
  }

  private secBackfilled = false;
  private async pollSec() {
    if (!secReady()) {
      this.setStatus("sec", false, "Set SEC_USER_AGENT to 'Tavin Terminal your-email@example.com'");
      return;
    }
    const pages = this.secBackfilled ? [0] : [0, 100, 200, 300];
    let added = 0;
    for (const start of pages) {
      const list = await latestForm4(start, 100);
      for (const e of list) {
        if (this.filingIds.has(e.acc)) continue;
        try {
          const f = await fetchForm4(e.acc, e.url, e.filedAt);
          if (f) { this.addFiling(f); await this.store.saveFiling(f); added++; }
          else this.filingIds.add(e.acc);
        } catch (err: any) {
          log("sec", e.acc, err.message);
        }
      }
    }
    this.secBackfilled = true;
    if (added) {
      this.filings.sort((a, b) => b.filedAt - a.filedAt);
      const cutoff = Date.now() - 8 * 86400_000;
      this.filings = this.filings.filter((f) => f.filedAt >= cutoff);
      this.store.pruneFilings(cutoff).catch(() => {});
      this.bump("form4");
    }
    this.setStatus("sec", true, `${this.filings.length} filings in memory (+${added})`);
  }

  // ------------------------------------------------------------------ user data
  private async loadUsers() {
    this.users = new Map((await this.store.allUsers()).map((u) => [u.id, u]));
    this.watchBy = new Map();
    for (const r of await this.store.watchlists()) this.watchBy.set(r.userId, [...(this.watchBy.get(r.userId) || []), r.symbol]);
    this.watch = [...new Set([...this.watchBy.values()].flat())];
    this.picks = await this.store.picks();
    this.alerts = await this.store.alerts();
  }

  async reloadUser() {
    await this.loadUsers();
    for (const s of [...this.watch, ...this.picks.map((p) => p.symbol)]) if (this.assets.has(s)) this.liquid.add(s);
    this.resubscribe();
    this.bump("user");
    this.scheduleRecompute();
  }

  uptime() {
    return Math.round((Date.now() - this.bootedAt) / 1000);
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __engine: Engine | undefined;
}
/** keeps at most `max` evenly spaced points (always the last one) so mini-charts stay light */
function thin(a: number[], max: number): number[] {
  if (a.length <= max) return [...a];
  const step = a.length / max, out: number[] = [];
  for (let i = 0; i < max - 1; i++) out.push(a[Math.floor(i * step)]);
  out.push(a[a.length - 1]);
  return out;
}

export function getEngine(): Engine {
  if (!globalThis.__engine) globalThis.__engine = new Engine();
  return globalThis.__engine;
}

export type { Filing };
void OPEN;
