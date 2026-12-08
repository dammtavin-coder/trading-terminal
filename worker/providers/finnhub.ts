// Finnhub adapter (free key): company & market news, live trades for up to 50 symbols, company profiles
// (market cap, industry) and single-symbol quotes. It can't scan the whole market on the free plan,
// so as DATA_PROVIDER it only powers the watchlist-sized parts of the app.
// Docs: https://finnhub.io/docs/api
import WebSocket from "ws";
import type { Bar } from "../../lib/types";
import { fetchJson, RateLimiter, log } from "../util";
import type { Asset, MarketDataProvider, RawNews, Snapshot, Timeframe, TradeTick } from "./types";
import { NotSupported } from "./types";

const API = "https://finnhub.io/api/v1";

export class FinnhubClient {
  // free plan: 60 calls/min
  limiter = new RateLimiter(55, 60_000);
  constructor(private key: string) {}
  get<T>(path: string) {
    const sep = path.includes("?") ? "&" : "?";
    return fetchJson<T>(`${API}${path}${sep}token=${this.key}`, {}, { limiter: this.limiter });
  }

  async marketNews(): Promise<RawNews[]> {
    const list = await this.get<any[]>("/news?category=general");
    return list.map((n) => this.toNews(n));
  }
  async companyNews(symbol: string, fromDate: string, toDate: string): Promise<RawNews[]> {
    const list = await this.get<any[]>(`/company-news?symbol=${symbol}&from=${fromDate}&to=${toDate}`);
    return list.slice(0, 30).map((n) => this.toNews(n, symbol));
  }
  private toNews(n: any, symbol?: string): RawNews {
    const related = String(n.related || "").split(",").map((s: string) => s.trim()).filter((s: string) => /^[A-Z]{1,5}$/.test(s));
    return {
      id: `fh-${n.id}`, ts: n.datetime * 1000, headline: n.headline || "", summary: n.summary || "",
      source: n.source || "Finnhub", author: "", url: n.url || "", symbols: symbol ? [symbol, ...related.filter((r) => r !== symbol)] : related,
    };
  }
  /** market cap in dollars + industry */
  async profile(symbol: string): Promise<{ mcap: number | null; industry: string | null }> {
    const p = await this.get<any>(`/stock/profile2?symbol=${symbol}`);
    return { mcap: p?.marketCapitalization ? p.marketCapitalization * 1e6 : null, industry: p?.finnhubIndustry || null };
  }
  async quote(symbol: string) {
    const q = await this.get<any>(`/quote?symbol=${symbol}`);
    return q && q.c ? { price: q.c as number, ts: (q.t as number) * 1000, prevClose: q.pc as number } : null;
  }

  /** live trades (free plan: up to 50 symbols) */
  streamTrades(symbols: string[], onTick: (t: TradeTick) => void) {
    let ws: WebSocket | null = null;
    let current = symbols.slice(0, 50);
    let closed = false;
    const sub = (type: "subscribe" | "unsubscribe", list: string[]) => list.forEach((s) => ws?.send(JSON.stringify({ type, symbol: s })));
    const connect = () => {
      ws = new WebSocket(`wss://ws.finnhub.io?token=${this.key}`);
      ws.on("open", () => sub("subscribe", current));
      ws.on("message", (raw) => {
        const m = JSON.parse(String(raw));
        if (m.type === "trade") for (const t of m.data || []) onTick({ s: t.s, p: t.p, t: t.t });
      });
      ws.on("close", () => { if (!closed) setTimeout(connect, 5000); });
      ws.on("error", (e) => log("finnhub-ws", e.message));
    };
    connect();
    return {
      setSymbols: (s: string[]) => {
        const next = s.slice(0, 50);
        if (ws?.readyState === WebSocket.OPEN) {
          sub("unsubscribe", current.filter((x) => !next.includes(x)));
          sub("subscribe", next.filter((x) => !current.includes(x)));
        }
        current = next;
      },
      close: () => { closed = true; ws?.close(); },
    };
  }
}

export class FinnhubProvider implements MarketDataProvider {
  name = "Finnhub";
  realtimeFullMarket = false;
  capabilities = { fullMarket: false, delayedFullMarket: false, news: true, calendar: false };
  constructor(private client: FinnhubClient) {}
  async listAssets(): Promise<Asset[]> {
    const list = await this.client.get<any[]>("/stock/symbol?exchange=US");
    return list
      .filter((a) => (a.type === "Common Stock" || a.type === "ETP") && /^[A-Z]{1,5}$/.test(a.symbol))
      .map((a) => ({ symbol: a.symbol, name: a.description, exchange: a.mic, isEtf: a.type === "ETP" }));
  }
  async getQuotes(symbols: string[]) {
    const out = new Map<string, { price: number; ts: number }>();
    for (const s of symbols.slice(0, 50)) {
      const q = await this.client.quote(s).catch(() => null);
      if (q) out.set(s, { price: q.price, ts: q.ts });
    }
    return out;
  }
  async getSnapshot(symbols: string[]): Promise<Map<string, Snapshot>> {
    const out = new Map<string, Snapshot>();
    for (const s of symbols.slice(0, 50)) {
      const q = await this.client.quote(s).catch(() => null);
      if (q) out.set(s, { price: q.price, priceTs: q.ts, day: null, prevDay: { t: 0, o: q.prevClose, h: q.prevClose, l: q.prevClose, c: q.prevClose, v: 0 } });
    }
    return out;
  }
  async getBars(): Promise<Map<string, Bar[]>> { throw new NotSupported("Finnhub candles need a paid plan"); }
  async getRecentBars(_s: string, _tf: Timeframe, _start: Date): Promise<Bar[]> { throw new NotSupported("Finnhub candles need a paid plan"); }
  streamTrades(symbols: string[], onTick: (t: TradeTick) => void) { return this.client.streamTrades(symbols, onTick); }
  async getNews(): Promise<RawNews[]> { return this.client.marketNews(); }
}
