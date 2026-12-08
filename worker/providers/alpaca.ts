// Alpaca Market Data adapter.
//   Free plan (ALPACA_FEED=iex): live prices from the IEX exchange + full-market (SIP) data 15 min behind.
//   Paid plan (ALPACA_FEED=sip): everything live.
// Docs: https://docs.alpaca.markets/docs/about-market-data-api
import WebSocket from "ws";
import type { Bar } from "../../lib/types";
import { fetchJson, RateLimiter, HttpError, chunk, log } from "../util";
import type { Asset, MarketDataProvider, RawNews, Session, Snapshot, Timeframe, TradeTick } from "./types";
import { NotSupported } from "./types";

const DATA = "https://data.alpaca.markets";
const TRADING = process.env.ALPACA_TRADING_URL || "https://paper-api.alpaca.markets";
const MAJOR = new Set(["NYSE", "NASDAQ", "AMEX", "ARCA", "BATS"]);
// names that are not common stock / ETFs
const JUNK = /\b(warrants?|rights?|units?|preferred|pfd|depositary shares? representing|notes due|% (?:senior|notes)|debentures|subordinated)\b/i;

type AlpacaBar = { t: string; o: number; h: number; l: number; c: number; v: number };
const toBar = (b: AlpacaBar): Bar => ({ t: Date.parse(b.t), o: b.o, h: b.h, l: b.l, c: b.c, v: b.v });

export class AlpacaProvider implements MarketDataProvider {
  name = "Alpaca";
  private paid = (process.env.ALPACA_FEED || "iex").toLowerCase() === "sip";
  realtimeFullMarket = this.paid;
  capabilities = { fullMarket: true, delayedFullMarket: true, news: true, calendar: true };
  // free plan: 200 requests/min. Keep headroom.
  private limiter = new RateLimiter(this.paid ? 1000 : 170, 60_000);
  private delayedSnapshotsWork: boolean | null = null;

  constructor(private key: string, private secret: string) {}

  private get headers() {
    return { "APCA-API-KEY-ID": this.key, "APCA-API-SECRET-KEY": this.secret, accept: "application/json" };
  }
  private get<T>(url: string) {
    return fetchJson<T>(url, { headers: this.headers }, { limiter: this.limiter });
  }
  /** on the free plan SIP requests must end 15+ minutes ago */
  private sipEnd(end?: Date): Date {
    const limit = new Date(Date.now() - 16 * 60_000);
    if (this.paid) return end ?? new Date();
    return !end || end > limit ? limit : end;
  }

  async listAssets(): Promise<Asset[]> {
    const list = await this.get<any[]>(`${TRADING}/v2/assets?status=active&asset_class=us_equity`);
    return list
      .filter((a) => a.tradable && MAJOR.has(a.exchange) && /^[A-Z]{1,5}$/.test(a.symbol) && !JUNK.test(a.name || ""))
      .map((a) => ({
        symbol: a.symbol,
        name: String(a.name || a.symbol).replace(/\s+(Common Stock|Class A Common Stock|Ordinary Shares).*$/i, ""),
        exchange: a.exchange,
        isEtf: a.exchange === "ARCA" || /\b(ETF|Fund|Trust|ETN|Shares)\b/.test(a.name || ""),
      }));
  }

  async getQuotes(symbols: string[]) {
    const snaps = await this.getSnapshot(symbols, "live");
    const out = new Map<string, { price: number; ts: number }>();
    for (const [s, v] of snaps) if (v.price != null && v.priceTs != null) out.set(s, { price: v.price, ts: v.priceTs });
    return out;
  }

  async getSnapshot(symbols: string[], mode: "live" | "delayed"): Promise<Map<string, Snapshot>> {
    let feed = mode === "live" ? (this.paid ? "sip" : "iex") : this.paid ? "sip" : "delayed_sip";
    if (feed === "delayed_sip" && this.delayedSnapshotsWork === false) throw new NotSupported("delayed_sip snapshots");
    const out = new Map<string, Snapshot>();
    for (const part of chunk(symbols, 800)) {
      let res: Record<string, any>;
      try {
        res = await this.get<Record<string, any>>(`${DATA}/v2/stocks/snapshots?feed=${feed}&symbols=${part.join(",")}`);
        if (feed === "delayed_sip") this.delayedSnapshotsWork = true;
      } catch (e) {
        if (feed === "delayed_sip" && e instanceof HttpError && e.status >= 400 && e.status < 500) {
          log("alpaca", "delayed_sip snapshots not available on this plan — falling back to 15-min-old SIP bars");
          this.delayedSnapshotsWork = false;
          throw new NotSupported("delayed_sip snapshots");
        }
        throw e;
      }
      for (const [s, v] of Object.entries(res)) {
        if (!v) continue;
        out.set(s, {
          price: v.latestTrade?.p ?? null,
          priceTs: v.latestTrade?.t ? Date.parse(v.latestTrade.t) : null,
          day: v.dailyBar ? toBar(v.dailyBar) : null,
          prevDay: v.prevDailyBar ? toBar(v.prevDailyBar) : null,
        });
      }
    }
    return out;
  }

  async getBars(symbols: string[], tf: Timeframe, start: Date, end?: Date, onPage?: (b: Map<string, Bar[]>) => void) {
    const out = new Map<string, Bar[]>();
    const e = this.sipEnd(end);
    if (e <= start) return out;
    // symbols per request: keep each response well under the 10k-bar page size
    const per = tf === "1Day" ? 200 : 100;
    for (const part of chunk(symbols, per)) {
      let token: string | undefined;
      do {
        const url =
          `${DATA}/v2/stocks/bars?feed=sip&adjustment=split&limit=10000&timeframe=${tf}` +
          `&start=${start.toISOString()}&end=${e.toISOString()}&symbols=${part.join(",")}` +
          (token ? `&page_token=${token}` : "");
        const res = await this.get<{ bars: Record<string, AlpacaBar[]>; next_page_token?: string }>(url);
        const page = new Map<string, Bar[]>();
        for (const [s, arr] of Object.entries(res.bars || {})) {
          const bars = arr.map(toBar);
          page.set(s, bars);
          if (!onPage) out.set(s, (out.get(s) || []).concat(bars));
        }
        onPage?.(page);
        token = res.next_page_token || undefined;
      } while (token);
    }
    return out;
  }

  async getRecentBars(symbol: string, tf: Timeframe, start: Date): Promise<Bar[]> {
    // full-market bars up to 15 min ago, then IEX bars for the most recent 15 minutes (free plan)
    const sip = (await this.getBars([symbol], tf, start)).get(symbol) || [];
    if (this.paid) return sip;
    const from = sip.length ? new Date(sip[sip.length - 1].t + 1) : start;
    try {
      const res = await this.get<{ bars: AlpacaBar[] | null }>(
        `${DATA}/v2/stocks/${symbol}/bars?feed=iex&timeframe=${tf}&start=${from.toISOString()}&limit=10000`
      );
      return sip.concat((res.bars || []).map(toBar));
    } catch {
      return sip;
    }
  }

  async getCalendar(start: string, end: string): Promise<Session[]> {
    const list = await this.get<any[]>(`${TRADING}/v2/calendar?start=${start}&end=${end}`);
    return list.map((d) => ({ date: d.date, open: d.open, close: d.close }));
  }

  async getNews(since: number, maxPages = 1): Promise<RawNews[]> {
    const out: RawNews[] = [];
    let token: string | undefined;
    for (let page = 0; page < maxPages; page++) {
      const res = await this.get<{ news: any[]; next_page_token?: string }>(
        `${DATA}/v1beta1/news?limit=50&sort=desc&start=${new Date(since).toISOString()}` + (token ? `&page_token=${token}` : "")
      );
      for (const n of res.news || [])
        out.push({
          id: `alp-${n.id}`, ts: Date.parse(n.created_at), headline: n.headline || "", summary: n.summary || "",
          source: n.source === "benzinga" ? "Benzinga" : n.source || "Alpaca", author: n.author || "", url: n.url || "",
          symbols: (n.symbols || []).filter((s: string) => /^[A-Z]{1,5}$/.test(s)),
        });
      token = res.next_page_token || undefined;
      if (!token) break;
    }
    return out;
  }

  /** live trades for a few symbols (free plan: up to 30, IEX only) */
  streamTrades(symbols: string[], onTick: (t: TradeTick) => void) {
    const url = `wss://stream.data.alpaca.markets/v2/${this.paid ? "sip" : "iex"}`;
    let ws: WebSocket | null = null;
    let current = symbols.slice(0, this.paid ? 1000 : 30);
    let closed = false;
    const connect = () => {
      ws = new WebSocket(url);
      ws.on("open", () => ws!.send(JSON.stringify({ action: "auth", key: this.key, secret: this.secret })));
      ws.on("message", (raw) => {
        for (const m of JSON.parse(String(raw))) {
          if (m.T === "success" && m.msg === "authenticated") ws!.send(JSON.stringify({ action: "subscribe", trades: current }));
          else if (m.T === "t") onTick({ s: m.S, p: m.p, t: Date.parse(m.t) });
          else if (m.T === "error") log("alpaca-ws", m.msg);
        }
      });
      ws.on("close", () => { if (!closed) setTimeout(connect, 5000); });
      ws.on("error", (e) => log("alpaca-ws", e.message));
    };
    connect();
    return {
      setSymbols: (s: string[]) => {
        const next = s.slice(0, this.paid ? 1000 : 30);
        if (ws?.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ action: "unsubscribe", trades: current }));
          ws.send(JSON.stringify({ action: "subscribe", trades: next }));
        }
        current = next;
      },
      close: () => { closed = true; ws?.close(); },
    };
  }
}
